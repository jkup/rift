import type { GeneratorExpressionFrame } from "./generator-expression.js";
import type { Expr } from "./syntax.js";
import { applyUnaryValueOperator } from "./unary-operator.js";
import { applyBinaryOperator } from "./binary-operator.js";
import { instanceofOperator } from "./builtins/function.js";
import { skipsRightOperand } from "./binary-operator.js";
import {
    normal,
    truthy,
    type Value,
    type OperationContext,
    type ThrowCompletion,
    type ValueCompletion,
} from "./runtime.js";

type ValueFrame = Extract<
    GeneratorExpressionFrame,
    { kind: "conditional" | "branch" | "unary" | "left" | "right" }
>;
export function resumeValueExpression(
    frame: ValueFrame,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): { type: "normal"; value: Value; expression: Expr | null } | ThrowCompletion {
    if (frame.kind === "conditional") {
        frames.push({ kind: "branch", expression: frame.expression });
        return {
            type: "normal",
            value,
            expression: truthy(value) ? frame.expression.consequent : frame.expression.alternate,
        };
    }
    if (frame.kind === "branch") {
        return { type: "normal", value, expression: null };
    }
    if (frame.kind === "left") {
        if (skipsRightOperand(frame.expression.op, value)) {
            return { type: "normal", value, expression: null };
        }
        frames.push({ kind: "right", expression: frame.expression, left: value });
        return { type: "normal", value, expression: frame.expression.right };
    }
    const node = frame.expression;
    let computed: ValueCompletion;
    if (frame.kind === "unary") {
        computed = applyUnaryValueOperator(node.op, value, context, node.loc);
    } else if (node.op === "instanceof") {
        computed = instanceofOperator(frame.left, value, context, node.loc);
    } else if (node.op === "??" || node.op === "&&" || node.op === "||" || node.op === ",") {
        computed = normal(value);
    } else {
        computed = applyBinaryOperator(node.op, frame.left, value, context, node.loc);
    }
    return computed.type === "throw"
        ? computed
        : { type: "normal", value: computed.value, expression: null };
}
