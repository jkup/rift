import type { Parser } from "./parser.js";
import type { Expr } from "./syntax.js";
import { lineTerminatorBetween } from "./script-prologue.js";
import type { Token } from "./lexer.js";
import type { SyntaxCapability } from "./outcomes.js";

export function propertyNameFailure(parser: Parser, token: Token, code: SyntaxCapability): void {
    // Atomic names cannot conceal structural delimiters. Keep punctuation
    // failures blocked so a rejected property cannot consume a scope's brace.
    if (["string", "number", "bigint", "private-identifier", "eof"].includes(token.kind)) {
        parser.grammarFailure("expected property name", token.loc, code);
    } else {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: code },
            "expected property name",
            token.loc,
        );
    }
}

export function canInsertSemicolon(parser: Parser): boolean {
    if (parser.current().kind === "eof" || parser.at("}")) {
        return true;
    }
    return (
        parser.index > 0 &&
        lineTerminatorBetween(parser.source.text, parser.token(parser.index - 1), parser.current())
    );
}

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

export function expectGrammarWord(parser: Parser, text: string): void {
    const token = parser.current();
    if (parser.at(text)) {
        parser.take();
        return;
    }
    expectGrammarToken(parser, text);
    if (token.kind === "word") {
        parser.take();
    }
}

export function groupSeparator(parser: Parser): boolean {
    if (parser.eat(",")) {
        return true;
    }
    if (!parser.at(";")) {
        return false;
    }
    parser.grammarFailure("expected ')', found ';'", parser.current().loc);
    parser.take();
    return !parser.at(")");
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
