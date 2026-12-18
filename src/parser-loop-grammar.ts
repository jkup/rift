import type { Parser } from "./parser.js";
import type { Expr } from "./syntax.js";
import type { Location, SuperContext } from "./syntax.js";
import type { ModuleSyntax } from "./module-syntax.js";

export function validateForAwait(
    parser: Parser,
    awaited: boolean,
    asynchronous: boolean,
    superContext: SuperContext,
    module: ModuleSyntax | null,
    loc: Location,
): void {
    if (!awaited) {
        return;
    }
    if (!asynchronous) {
        parser.controlFailure("for-await requires an async body", loc, "parse.unexpected");
    }
    if (parser.functions !== 0) {
        return;
    }
    if (module !== null && superContext === "none") {
        module.hasTopLevelAwait = true;
    } else {
        parser.controlFailure("for-await is forbidden in a static block", loc, "parse.unexpected");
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
