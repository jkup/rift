import type { Parser } from "./parser.js";
import type { Expr, Stmt, Location } from "./syntax.js";
import type { Token } from "./lexer.js";
import { auditsGrammar, type ParserPurpose } from "./parser-structural-types.js";
import { operatorPrecedence } from "./parser-operators.js";
import { lineTerminatorBetween } from "./script-prologue.js";

export function checkNullishMixing(
    parser: Parser,
    operator: Token,
    left: Expr,
    right: Expr,
    parenthesized: Map<Expr, boolean>,
): void {
    const op = operator.text;
    if (op !== "??" && op !== "&&" && op !== "||") {
        return;
    }
    for (const operand of [left, right]) {
        if (operand.kind !== "binary" || parenthesized.has(operand)) {
            continue;
        }
        if (
            (op === "??" && (operand.op === "&&" || operand.op === "||")) ||
            (op !== "??" && operand.op === "??")
        ) {
            parser.expressionFailure(
                "nullish and logical operators require parentheses",
                operator.loc,
            );
        }
    }
}

export function objectExpressionTail(parser: Parser, value: Expr): Expr {
    const token = parser.current();
    if (generatorPropertyAhead(parser)) {
        return value;
    }
    if (
        token.escaped === true ||
        token.text === "," ||
        token.text === ":" ||
        (token.text !== "++" && token.text !== "--" && operatorPrecedence(token.text, true) === 0)
    ) {
        return value;
    }
    parser.grammarFailure("expected '}', found '" + token.text + "'", token.loc);
    return parser.error === null ? parser.expression(1, true, value) : value;
}

function generatorPropertyAhead(parser: Parser): boolean {
    if (!parser.at("*")) {
        return false;
    }
    const key = parser.token(parser.index + 1);
    return (
        key.text === "[" ||
        (["word", "string", "number", "bigint", "private-identifier"].includes(key.kind) &&
            parser.token(parser.index + 2).text === "(")
    );
}

function continueArrowExpression(parser: Parser, min: number, allowIn: boolean): boolean {
    if (!allowIn && parser.at("in")) {
        return false;
    }
    if (min === 0 && parser.at(",")) {
        return true;
    }
    const token = parser.current();
    if (
        parser.index > 0 &&
        lineTerminatorBetween(parser.source.text, parser.token(parser.index - 1), token)
    ) {
        return false;
    }
    if (token.escaped === true || operatorPrecedence(token.text, true) === 0 || parser.at(",")) {
        return false;
    }
    parser.grammarFailure("unparenthesized arrow before operator", token.loc, "parse.unexpected");
    return parser.error === null;
}

export function missingPrimary(parser: Parser): Expr | null {
    const token = parser.current();
    const missing =
        token.kind === "eof" ||
        (token.kind === "punct" &&
            [
                ")",
                "]",
                "}",
                ";",
                ",",
                ":",
                ".",
                "*",
                "**",
                "%",
                "=",
                "+=",
                "-=",
                "*=",
                "%=",
                "**=",
                "&=",
                "|=",
                "^=",
                "<<=",
                ">>=",
                ">>>=",
                "&&=",
                "||=",
                "??=",
                "?",
                "??",
                "&&",
                "||",
                "==",
                "===",
                "!=",
                "!==",
                "<",
                ">",
                "<=",
                ">=",
                "<<",
                ">>",
                ">>>",
                "&",
                "|",
                "^",
            ].includes(token.text));
    if (!missing) {
        return null;
    }
    parser.grammarFailure(
        "unsupported or unexpected syntax: " + token.text,
        token.loc,
        "parse.unexpected",
    );
    // Keep the delimiter/operator for its owning production. Statement parsing
    // separately rejects a continuation that cannot consume any input.
    return { kind: "literal", loc: token.loc, value: null };
}

export function rejectedPrimary(parser: Parser, token: Token): Expr {
    const loc = token.loc;
    if (token.kind === "private-identifier") {
        parser.grammarFailure("unexpected private identifier", loc, "parse.unexpected");
        return { kind: "literal", loc, value: null };
    }
    if (token.kind === "word" && token.text !== "import" && token.text !== "export") {
        parser.grammarFailure(
            "unsupported or unexpected syntax: " + token.text,
            loc,
            "parse.unexpected",
        );
        return { kind: "identifier", loc, name: token.text };
    }
    parser.fail(
        { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
        "unsupported or unexpected syntax: " + token.text,
        loc,
    );
    return { kind: "literal", loc, value: null };
}

export function privateInAhead(parser: Parser, min: number, allowIn: boolean): boolean {
    if (
        !parser.privateSyntaxEnabled ||
        parser.current().kind !== "private-identifier" ||
        !allowIn ||
        min > 9
    ) {
        return false;
    }
    const next = parser.token(parser.index + 1);
    return next.kind === "word" && next.text === "in" && next.escaped !== true;
}

export function singleArrowAhead(parser: Parser, min: number): boolean {
    if (parser.current().kind !== "word" || parser.token(parser.index + 1).text !== "=>") {
        return false;
    }
    if (min > 1) {
        parser.grammarFailure("arrow requires an assignment expression", parser.current().loc);
    }
    return true;
}

export function auditTarget(
    purpose: ParserPurpose,
    target: Expr,
    candidates: Location[],
    diagnosticLoc: Location,
): boolean {
    if (
        purpose === "bounded-assignment-audit" ||
        purpose === "bounded-pattern-audit" ||
        purpose === "bounded-grammar-audit" ||
        (auditsGrammar(purpose) && isMissingTarget(target, candidates))
    ) {
        candidates.push(diagnosticLoc);
        return true;
    }
    return false;
}

function isMissingTarget(target: Expr, candidates: readonly Location[]): boolean {
    if (target.kind !== "literal" || target.value !== null) {
        return false;
    }
    for (const candidate of candidates) {
        if (candidate.line === target.loc.line && candidate.column === target.loc.column) {
            return true;
        }
    }
    return false;
}

export function parseReservedAssignment(parser: Parser): Stmt | null {
    const token = parser.current();
    if (
        token.kind !== "word" ||
        ![
            "break",
            "case",
            "catch",
            "continue",
            "debugger",
            "default",
            "delete",
            "do",
            "else",
            "finally",
            "for",
            "function",
            "if",
            "in",
            "instanceof",
            "new",
            "return",
            "super",
            "switch",
            "throw",
            "try",
            "typeof",
            "var",
            "void",
            "while",
            "with",
            "const",
            "class",
            "extends",
        ].includes(token.text) ||
        parser.token(parser.index + 1).text !== "="
    ) {
        return null;
    }
    parser.grammarFailure(
        "reserved assignment target: " + token.text,
        token.loc,
        "parse.unexpected",
    );
    parser.take();
    parser.take();
    // The rejected keyword has no nested syntax. Retain the entire RHS, whose
    // functions and expressions must still satisfy the whole-source audit.
    const expression = parser.expression(0);
    parser.statementTerminator();
    return { kind: "expression", loc: token.loc, expression };
}

export function continueAssignmentExpression(
    parser: Parser,
    left: Expr,
    min: number,
    allowIn: boolean,
    parenthesized: Map<Expr, boolean>,
): boolean {
    if (parenthesized.has(left)) {
        return true;
    }
    if (left.kind === "yield") {
        // Yield consumes its own AssignmentExpression operand. Only a comma
        // can extend it; a newline ends an operand-free yield before the next statement.
        return min === 0 && parser.at(",");
    }
    return (
        left.kind !== "function" ||
        left.source?.arrow !== true ||
        continueArrowExpression(parser, min, allowIn)
    );
}
