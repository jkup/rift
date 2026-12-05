import type { Parser } from "./parser.js";
import type { Expr } from "./syntax.js";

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
