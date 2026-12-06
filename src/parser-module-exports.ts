import type { Parser } from "./parser.js";
import type { ModuleSyntax } from "./module-syntax.js";
import type { Stmt, DestructuringPattern, Location } from "./syntax.js";
import { expectGrammarWord } from "./parser-grammar-boundaries.js";
import { moduleExportName, validModuleBinding } from "./parser-module-names.js";
import { parseModuleRequest } from "./parser-module-imports.js";
import type { Token } from "./lexer.js";

export function parseModuleExport(parser: Parser, module: ModuleSyntax): Stmt {
    const keyword = parser.take();
    if (parser.eat("*")) {
        const name = parser.eat("as") ? moduleExportName(parser).text : null;
        expectGrammarWord(parser, "from");
        const request = parseModuleRequest(parser, module);
        module.exports.push(
            name === null
                ? { kind: "star", request, loc: keyword.loc }
                : { kind: "namespace", exportName: name, request, loc: keyword.loc },
        );
        parser.statementTerminator();
        return { kind: "empty", loc: keyword.loc };
    }
    if (parser.eat("{")) {
        exportClause(parser, module);
        return { kind: "empty", loc: keyword.loc };
    }
    if (parser.at("default")) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            "default export preparation is not available",
            parser.current().loc,
        );
        return { kind: "empty", loc: keyword.loc };
    }
    if (!["var", "let", "const", "function", "class", "async"].includes(parser.current().text)) {
        parser.grammarFailure("expected export declaration", parser.current().loc);
        return { kind: "empty", loc: keyword.loc };
    }
    const declaration = parser.statement();
    const names = exportedDeclarationNames(declaration);
    if (
        ![
            "var",
            "let",
            "const",
            "function",
            "class-declaration",
            "pattern-declaration",
            "declaration-list",
        ].includes(declaration.kind)
    ) {
        parser.grammarFailure("export requires a declaration", declaration.loc);
    }
    for (const name of names) {
        module.exports.push({
            kind: "local",
            exportName: name,
            localName: name,
            loc: declaration.loc,
        });
    }
    return declaration;
}

function exportClause(parser: Parser, module: ModuleSyntax): void {
    const names: { name: Token; exported: string; loc: Location }[] = [];
    while (parser.error === null && !parser.at("}") && parser.current().kind !== "eof") {
        const name = moduleExportName(parser);
        const exported = parser.eat("as") ? moduleExportName(parser).text : name.text;
        names.push({ name, exported, loc: name.loc });
        if (!parser.eat(",")) {
            break;
        }
    }
    parser.expect("}");
    const request = parser.eat("from") ? parseModuleRequest(parser, module) : null;
    for (const entry of names) {
        if (request === null) {
            if (!validModuleBinding(entry.name)) {
                parser.grammarFailure("local export requires an identifier", entry.loc);
            }
            module.exports.push({
                kind: "local",
                localName: entry.name.text,
                exportName: entry.exported,
                loc: entry.loc,
            });
        } else {
            module.exports.push({
                kind: "indirect",
                importName: entry.name.text,
                exportName: entry.exported,
                request,
                loc: entry.loc,
            });
        }
    }
    parser.statementTerminator();
}

function exportedDeclarationNames(statement: Stmt): string[] {
    const names: string[] = [];
    const statements = [statement];
    while (statements.length !== 0) {
        const current = statements.pop()!;
        if (current.kind === "declaration-list") {
            for (let index = current.declarations.length - 1; index >= 0; index--) {
                statements.push(current.declarations[index]);
            }
        } else if (current.kind === "var") {
            for (const declaration of current.declarations) {
                names.push(declaration.name);
            }
        } else if (
            current.kind === "let" ||
            current.kind === "const" ||
            current.kind === "function"
        ) {
            names.push(current.name);
        } else if (current.kind === "class-declaration") {
            if (current.value.name !== null) {
                names.push(current.value.name.name);
            }
        } else if (current.kind === "pattern-declaration") {
            names.push(...patternNames(current.pattern));
        }
    }
    return names;
}

function patternNames(pattern: DestructuringPattern): string[] {
    const names: string[] = [];
    const pending = [pattern];
    while (pending.length !== 0) {
        const current = pending.pop()!;
        if (current.kind === "binding") {
            names.push(current.site.name);
            continue;
        }
        if (current.kind === "target") {
            continue;
        }
        if (current.rest !== null) {
            pending.push(current.rest);
        }
        if (current.kind === "array-pattern") {
            for (let index = current.elements.length - 1; index >= 0; index--) {
                const element = current.elements[index];
                if (element !== null) {
                    pending.push(element.pattern);
                }
            }
        } else {
            for (let index = current.properties.length - 1; index >= 0; index--) {
                pending.push(current.properties[index].element.pattern);
            }
        }
    }
    return names;
}
