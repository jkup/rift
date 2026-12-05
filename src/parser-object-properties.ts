import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import { literalPropertyName } from "./parser-token-values.js";

export function objectLiteralName(parser: Parser, token: Token): string {
    if (token.kind === "private-identifier") {
        parser.grammarFailure(
            "private names are forbidden in object literals",
            token.loc,
            "parse.object-key",
        );
    } else if (!["word", "string", "number", "bigint"].includes(token.kind)) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.object-key" },
            "expected literal property name",
            token.loc,
        );
    }
    return literalPropertyName(token);
}
