import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import { literalPropertyName } from "./parser-token-values.js";
import type { Expr, FormalParameter, FunctionSource, Stmt } from "./syntax.js";

export function objectMethodValue(
    first: Token,
    fn: { params: string[]; parameters: FormalParameter[]; body: Stmt[]; source: FunctionSource },
    asynchronous: boolean,
): Expr {
    // functionTail tracks the async grammar context; its caller supplies source metadata.
    const source: FunctionSource = asynchronous ? { ...fn.source, async: true } : fn.source;
    return {
        kind: "function",
        loc: first.loc,
        params: fn.params,
        parameters: fn.parameters,
        body: fn.body,
        source: { ...source, method: true },
    };
}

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
