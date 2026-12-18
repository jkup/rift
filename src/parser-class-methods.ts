import { canInsertSemicolon } from "./parser-grammar-boundaries.js";
import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { Expr, FormalParameter, FunctionSource, Stmt } from "./syntax.js";

export function classMethodValue(
    parser: Parser,
    first: Token,
    fn: { params: string[]; parameters: FormalParameter[]; body: Stmt[]; source: FunctionSource },
    asynchronous: boolean,
    kind: "method" | "get" | "set",
): Extract<Expr, { kind: "function" }> {
    if (
        (kind === "get" && fn.parameters.length !== 0) ||
        (kind === "set" && (fn.parameters.length !== 1 || fn.source.rest === true))
    ) {
        parser.classFailure("invalid class accessor parameters", first.loc);
    }
    if (new Set(fn.params).size !== fn.params.length) {
        parser.formalFailure("duplicate class method parameter", first.loc);
    }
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

export function classFieldTerminator(parser: Parser, token: Token, uninitialized: boolean): void {
    // Auto-accessors belong to the decorators proposal. Do not certify their
    // still-unsupported grammar as an invalid ordinary field declaration.
    if (
        uninitialized &&
        token.kind === "word" &&
        token.text === "accessor" &&
        token.escaped !== true &&
        !canInsertSemicolon(parser) &&
        !parser.at(";")
    ) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            "decorator auto-accessors are unsupported",
            token.loc,
        );
        return;
    }
    parser.statementTerminator();
}
