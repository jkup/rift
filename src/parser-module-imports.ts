import type { Parser } from "./parser.js";
import type { ModuleSyntax, ImportAttribute } from "./module-syntax.js";
import type { DeclarationSite, ImportPhase, Stmt } from "./syntax.js";
import { expectGrammarWord } from "./parser-grammar-boundaries.js";
import {
    consumeModuleWord,
    moduleBindingName,
    moduleExportName,
    validModuleBinding,
} from "./parser-module-names.js";

type PendingImport = { readonly importName: string | null; readonly local: DeclarationSite };

function parseImportPhase(parser: Parser): ImportPhase {
    const keyword = parser.current();
    const next = parser.token(parser.index + 1);
    if (keyword.kind !== "word") {
        return "evaluation";
    }
    const clause = next.kind === "punct" && (next.text === "*" || next.text === "{");
    if (keyword.text === "defer" && clause) {
        expectGrammarWord(parser, "defer");
        if (!parser.at("*")) {
            parser.grammarFailure("deferred import requires a namespace", next.loc);
        }
        return "defer";
    }
    // "source" is also a valid default binding. In "import source from
    // from 'x'", the first "from" names the source binding.
    const binding =
        next.kind === "word" &&
        (next.text !== "from" || parser.token(parser.index + 2).kind === "word");
    if (keyword.text === "source" && (binding || clause)) {
        expectGrammarWord(parser, "source");
        if (clause) {
            // Rejection audits must still visit every name and attribute.
            parser.grammarFailure("source import requires one binding", next.loc);
        }
        return "source";
    }
    return "evaluation";
}

export function parseModuleImport(parser: Parser, module: ModuleSyntax): Stmt {
    const keyword = parser.take();
    const phase = parseImportPhase(parser);
    const bindings: PendingImport[] = [];
    if (parser.current().kind !== "string") {
        if (!parser.at("*") && !parser.at("{")) {
            const importName = phase === "source" ? null : "default";
            bindings.push({ importName, local: moduleBindingName(parser) });
            if (parser.eat(",")) {
                if (phase === "source") {
                    parser.grammarFailure(
                        "source import requires one binding",
                        parser.current().loc,
                    );
                }
                importClause(parser, bindings);
            }
        } else {
            importClause(parser, bindings);
        }
        expectGrammarWord(parser, "from");
    }
    const request = parseModuleRequest(parser, module, phase);
    for (const binding of bindings) {
        module.imports.push({ request, importName: binding.importName, local: binding.local });
    }
    parser.statementTerminator();
    return { kind: "empty", loc: keyword.loc };
}

function importClause(parser: Parser, bindings: PendingImport[]): void {
    if (parser.eat("*")) {
        expectGrammarWord(parser, "as");
        bindings.push({ importName: null, local: moduleBindingName(parser) });
        return;
    }
    parser.expect("{");
    while (parser.error === null && !parser.at("}") && parser.current().kind !== "eof") {
        const name = moduleExportName(parser);
        let local: DeclarationSite;
        if (consumeModuleWord(parser, "as")) {
            local = moduleBindingName(parser);
        } else {
            if (!validModuleBinding(name)) {
                parser.grammarFailure("import name requires a local alias", name.loc);
            }
            local = { name: name.text, start: name.start, end: name.end, loc: name.loc };
        }
        bindings.push({ importName: name.text, local });
        if (!parser.eat(",")) {
            break;
        }
    }
    parser.expect("}");
}

export function parseModuleRequest(
    parser: Parser,
    module: ModuleSyntax,
    phase: ImportPhase = "evaluation",
): number {
    const specifier = parser.take();
    if (specifier.kind !== "string") {
        parser.grammarFailure("module specifier must be a string literal", specifier.loc);
    }
    const attributes: ImportAttribute[] = [];
    if (parser.eat("with")) {
        parser.expect("{");
        const names = new Set<string>();
        while (parser.error === null && !parser.at("}") && parser.current().kind !== "eof") {
            const key = parser.take();
            if (key.kind !== "word" && key.kind !== "string") {
                parser.grammarFailure("import attribute key must be a name or string", key.loc);
            }
            if (names.has(key.text)) {
                parser.grammarFailure("duplicate import attribute: " + key.text, key.loc);
            }
            names.add(key.text);
            parser.expect(":");
            const value = parser.take();
            if (value.kind !== "string") {
                parser.grammarFailure("import attribute value must be a string", value.loc);
            }
            attributes.push({ key: key.text, value: value.text });
            if (!parser.eat(",")) {
                break;
            }
        }
        parser.expect("}");
    }
    return module.request(specifier.text, attributes, phase);
}
