import type { Parser } from "./parser.js";
import type { Expr } from "./syntax.js";

// Retain surrounding syntax for rejection-only audits. The ordinary parse
// still fails at the missing token and cannot produce an executable plan.
export function expectGrammarToken(parser: Parser, text: string): void {
    if (!parser.eat(text)) {
        parser.grammarFailure(
            "expected '" + text + "', found '" + parser.current().text + "'",
            parser.current().loc,
        );
    }
}

export function parseRequiredOperand(parser: Parser, min = 0, allowIn = true): Expr {
    const token = parser.current();
    if (token.kind === "eof" || [")", ";", ":", "}"].includes(token.text)) {
        parser.grammarFailure(
            "unsupported or unexpected syntax: " + token.text,
            token.loc,
            "parse.unexpected",
        );
        return { kind: "literal", loc: token.loc, value: null };
    }
    return parser.expression(min, allowIn);
}

export function parseStatementCondition(parser: Parser): Expr {
    const parenthesized = parser.at("(");
    expectGrammarToken(parser, "(");
    // Without an opening parenthesis this brace starts the statement body.
    // With one, it can be a valid object expression and must be parsed normally.
    const condition: Expr =
        !parenthesized && parser.at("{")
            ? { kind: "literal", loc: parser.current().loc, value: null }
            : parseRequiredOperand(parser);
    expectGrammarToken(parser, ")");
    return condition;
}
