import type { Token } from "./lexer.js";

export function literalPropertyName(token: Token): string {
    if (token.kind === "number") {
        return String(Number(token.text.replaceAll("_", "")));
    }
    if (token.kind === "bigint") {
        return String(BigInt(token.text.slice(0, -1).replaceAll("_", "")));
    }
    return token.text;
}
