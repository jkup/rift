import type { Token } from "./lexer.js";
import type { ParsedBinding } from "./script-declarations.js";
import type { DeclarationStmt, Stmt } from "./syntax.js";

export function declarationStatement(
    keyword: Token,
    bindings: ParsedBinding[],
    declarations: Stmt[],
    hasPattern: boolean,
): DeclarationStmt {
    if (keyword.text === "var" && !hasPattern) {
        return {
            kind: "var",
            loc: keyword.loc,
            declarations: bindings.map((binding) => ({
                name: binding.site.name,
                init: binding.init,
            })),
        };
    }
    const first = declarations[0];
    if (
        first.kind !== "let" &&
        first.kind !== "const" &&
        first.kind !== "var" &&
        first.kind !== "pattern-declaration"
    ) {
        throw new Error("invalid declaration node");
    }
    return declarations.length === 1
        ? first
        : { kind: "declaration-list", loc: keyword.loc, declarations };
}
