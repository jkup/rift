import type { Parser } from "./parser.js";
import type { ModuleSyntax } from "./module-syntax.js";
import type { Stmt } from "./syntax.js";
import { parseModuleImport } from "./parser-module-imports.js";
import { parseModuleExport } from "./parser-module-exports.js";

export function parseModuleBody(parser: Parser, module: ModuleSyntax): Stmt[] {
    const body: Stmt[] = [];
    while (parser.error === null && parser.current().kind !== "eof") {
        const next = parser.token(parser.index + 1);
        const expression = next.kind === "punct" && (next.text === "(" || next.text === ".");
        if (parser.at("import") && !expression) {
            body.push(parseModuleImport(parser, module));
        } else if (parser.at("export")) {
            body.push(parseModuleExport(parser, module));
        } else {
            body.push(parser.statement());
        }
    }
    return body;
}
