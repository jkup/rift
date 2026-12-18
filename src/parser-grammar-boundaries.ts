import type { Parser } from "./parser.js";
import type { Expr } from "./syntax.js";
import { lineTerminatorBetween } from "./script-prologue.js";
import type { Token } from "./lexer.js";
import type { SyntaxCapability } from "./outcomes.js";
import { operatorPrecedence } from "./parser-operators.js";

export function startsOperand(token: Token): boolean {
    return (
        [
            "word",
            "number",
            "bigint",
            "string",
            "private-identifier",
            "template",
            "template-head",
        ].includes(token.kind) ||
        (token.kind === "punct" &&
            ["(", "[", "{", "/", "/=", "+", "-", "!", "~", "++", "--"].includes(token.text))
    );
}

export function skipInvalidBindingPrefix(parser: Parser): void {
    while (parser.error === null && (parser.at("++") || parser.at("--"))) {
        parser.grammarFailure(
            "expected binding identifier",
            parser.current().loc,
            "parse.binding-identifier",
        );
        parser.take();
    }
}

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

export function expressionListSeparator(parser: Parser, closing = ")"): boolean {
    if (parser.eat(",")) {
        return true;
    }
    if (!parser.at(";") && !startsOperand(parser.current())) {
        return false;
    }
    parser.grammarFailure(
        "expected '" + closing + "', found '" + parser.current().text + "'",
        parser.current().loc,
    );
    parser.eat(";");
    return !parser.at(closing);
}

export function parseRequiredOperand(parser: Parser, min = 0, allowIn = true): Expr {
    const token = parser.current();
    if (
        token.kind === "eof" ||
        (token.kind === "punct" && [")", ";", ":", "}"].includes(token.text))
    ) {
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

export function rejectedAwaitOperand(parser: Parser, token: Token, allowIn: boolean): Expr | null {
    if (parser.error !== null || token.text !== "await" || !startsOperand(parser.current())) {
        return null;
    }
    // Only a rejection audit reaches here: the forbidden reference was recorded
    // first. Retain its operand for whole-source and scope coverage.
    return { kind: "await", loc: token.loc, value: parser.expression(14, allowIn) };
}

export function recoverableBindingToken(token: Token): boolean {
    return (
        ["word", "number", "bigint", "string", "private-identifier"].includes(token.kind) ||
        (token.kind === "punct" && operatorPrecedence(token.text, true) !== 0)
    );
}
