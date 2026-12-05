import type { Parser } from "./parser.js";
import type { Expr } from "./syntax.js";

// These continuations only retain syntax for whole-source rejection audits.
// grammarFailure still blocks every ordinary executable plan.
export function parseForOperand(parser: Parser, min = 0, allowIn = true): Expr {
    const token = parser.current();
    if (parser.at(")") || parser.at(";")) {
        parser.grammarFailure(
            "unsupported or unexpected syntax: " + token.text,
            token.loc,
            "parse.unexpected",
        );
        return { kind: "literal", loc: token.loc, value: null };
    }
    return parser.expression(min, allowIn);
}

export function expectLoopToken(parser: Parser, text: string): void {
    if (!parser.eat(text)) {
        parser.grammarFailure(
            "expected '" + text + "', found '" + parser.current().text + "'",
            parser.current().loc,
        );
    }
}

export function finishLoopHeader(parser: Parser, operand: Expr): Expr;
export function finishLoopHeader(parser: Parser, operand: Expr | null): Expr | null;
export function finishLoopHeader(parser: Parser, operand: Expr | null): Expr | null {
    let result = operand;
    while (parser.error === null && (parser.at(";") || parser.at(","))) {
        const separator = parser.current();
        parser.grammarFailure("expected ')', found '" + separator.text + "'", separator.loc);
        parser.take();
        if (parser.at(")") || parser.at(";")) {
            continue;
        }
        const extra = parser.expression(0);
        result =
            result === null
                ? extra
                : { kind: "binary", loc: result.loc, op: ",", left: result, right: extra };
    }
    parser.expect(")");
    return result;
}
