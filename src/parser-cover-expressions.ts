import { lineTerminatorBetween } from "./script-prologue.js";
import type { Token } from "./lexer.js";
import type { Expr, Argument } from "./syntax.js";

export type CoverExpression = { value: Expr; token: Token; spread: boolean };

export function coverCall(prefix: Token, values: CoverExpression[]): Expr {
    const args: Argument[] = values.map((entry) =>
        entry.spread
            ? { kind: "spread", loc: entry.token.loc, expression: entry.value }
            : entry.value,
    );
    return {
        kind: "call",
        loc: prefix.loc,
        callee: { kind: "identifier", loc: prefix.loc, name: prefix.text },
        args,
    };
}

export function coverSequence(first: Token, values: CoverExpression[]): Expr {
    let value: Expr =
        values.length === 0 ? { kind: "literal", loc: first.loc, value: null } : values[0].value;
    for (let i = 1; i < values.length; i++) {
        value = {
            kind: "binary",
            loc: value.loc,
            op: ",",
            left: value,
            right: values[i].value,
        };
    }
    return value;
}

export function invalidAsyncPrefix(source: string, prefix: Token | null, first: Token): boolean {
    return (
        prefix !== null && (prefix.escaped === true || lineTerminatorBetween(source, prefix, first))
    );
}
