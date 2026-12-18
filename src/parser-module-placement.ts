import type { Parser } from "./parser.js";
import type { Stmt } from "./syntax.js";
import { ModuleSyntax } from "./module-syntax.js";
import { parseModuleImport } from "./parser-module-imports.js";
import { parseModuleExport } from "./parser-module-exports.js";

export function misplacedModuleDeclaration(parser: Parser, bounded: boolean): Stmt | null {
    if (!bounded || (!parser.at("import") && !parser.at("export"))) {
        return null;
    }
    const next = parser.token(parser.index + 1);
    if (parser.at("import") && next.kind === "punct" && (next.text === "(" || next.text === ".")) {
        return null;
    }
    const keyword = parser.current();
    parser.grammarFailure(
        parser.moduleSyntax === null
            ? "module declaration requires Module code"
            : "module declaration requires the top level",
        keyword.loc,
        "parse.unexpected",
    );
    if (parser.error !== null) {
        return { kind: "empty", loc: keyword.loc };
    }
    // Only rejection audits get here. Preserve the declaration's children for
    // whole-source coverage, without adding its bindings to the real module.
    const syntax = new ModuleSyntax();
    return keyword.text === "import"
        ? parseModuleImport(parser, syntax)
        : parseModuleExport(parser, syntax);
}
