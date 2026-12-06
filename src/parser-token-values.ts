import type { Token } from "./lexer.js";
import type { Expr } from "./syntax.js";

export function literalPropertyName(token: Token): string {
    if (token.kind === "number") {
        return String(Number(token.text.replaceAll("_", "")));
    }
    if (token.kind === "bigint") {
        return String(BigInt(token.text.slice(0, -1).replaceAll("_", "")));
    }
    return token.text;
}

export function tokenLiteral(token: Token): Expr {
    if (token.kind === "bigint") {
        return {
            kind: "bigint",
            loc: token.loc,
            value: token.text.slice(0, -1).replaceAll("_", ""),
        };
    }
    return {
        kind: "literal",
        loc: token.loc,
        value: token.kind === "string" ? token.text : Number(token.text.replaceAll("_", "")),
    };
}
