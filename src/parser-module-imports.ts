import type { Parser } from "./parser.js";
import type { ModuleSyntax, ImportAttribute } from "./module-syntax.js";
import type { DeclarationSite, Stmt } from "./syntax.js";
import { expectGrammarWord } from "./parser-grammar-boundaries.js";
import {
    consumeModuleWord,
    moduleBindingName,
    moduleExportName,
    validModuleBinding,
} from "./parser-module-names.js";

type PendingImport = { readonly importName: string | null; readonly local: DeclarationSite };

export function parseModuleImport(parser: Parser, module: ModuleSyntax): Stmt {
    const keyword = parser.take();
    const phase = parser.current();
    const next = parser.token(parser.index + 1);
    if (
        phase.kind === "word" &&
        phase.escaped !== true &&
        phase.text === "source" &&
        validModuleBinding(next) &&
        next.text !== "from"
    ) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            "import phase is unsupported",
            phase.loc,
        );
        return { kind: "empty", loc: keyword.loc };
    }
    const bindings: PendingImport[] = [];
    const deferred =
        phase.kind === "word" &&
        phase.text === "defer" &&
        phase.escaped !== true &&
        next.kind === "punct" &&
        (next.text === "*" || next.text === "{");
    if (deferred) {
        parser.take();
        if (!parser.at("*")) {
            // Rejection audits still need to visit every name and attribute.
            parser.grammarFailure("deferred import requires a namespace", next.loc);
        }
    }
    if (parser.current().kind !== "string") {
        if (!parser.at("*") && !parser.at("{")) {
            bindings.push({ importName: "default", local: moduleBindingName(parser) });
            if (parser.eat(",")) {
                importClause(parser, bindings);
            }
        } else {
            importClause(parser, bindings);
        }
        expectGrammarWord(parser, "from");
    }
    const request = parseModuleRequest(parser, module, deferred);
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

export function parseModuleRequest(parser: Parser, module: ModuleSyntax, deferred = false): number {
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
    return module.request(specifier.text, attributes, deferred);
}
