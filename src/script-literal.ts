import { normal, type OperationContext, type ValueCompletion } from "./runtime.js";
import type { Expr } from "./syntax.js";

export function scriptLiteral(
    expression: Extract<Expr, { kind: "literal" | "bigint" }>,
    context: OperationContext,
): ValueCompletion {
    if (expression.kind === "bigint") {
        for (let index = 0; index < expression.value.length; index++) {
            const tick = context.tick(expression.loc);
            if (tick.type === "throw") {
                return tick;
            }
        }
        return normal({ kind: "bigint", value: BigInt(expression.value) });
    }
    const value = expression.value;
    if (value === null) {
        return normal({ kind: "null" });
    }
    if (typeof value === "number") {
        return normal({ kind: "number", value });
    }
    if (typeof value === "boolean") {
        return normal({ kind: "boolean", value });
    }
    return normal({ kind: "string", value });
}
