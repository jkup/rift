import {
    deleteReferenceValue,
    getReferenceValue,
    putReferenceValue,
    scriptPropertyReference,
    updateReference,
    type EvaluationReference,
} from "./evaluation-reference.js";
import { applyBinaryOperator, skipsRightOperand } from "./binary-operator.js";
import {
    expressionStep,
    type ExpressionStep,
    type GeneratorExpressionFrame,
} from "./generator-expression.js";
import { normal, type Completion, type OperationContext, type Value } from "./runtime.js";
import type { AssignExpr, CompoundExpr, Location } from "./syntax.js";

type ReferenceFrame = Extract<
    GeneratorExpressionFrame,
    {
        kind:
            | "member-base"
            | "member-key"
            | "call-base"
            | "call-key"
            | "delete-base"
            | "delete-key"
            | "update-base"
            | "update-key"
            | "assignment-base"
            | "assignment-key"
            | "assignment-value"
            | "compound-value";
    }
>;

function completed(result: Completion): ExpressionStep {
    if (result.type === "throw") {
        return result;
    }
    if (result.type !== "normal") {
        throw new Error("invalid property operation completion");
    }
    return expressionStep(result.value);
}

// A compound read can coerce the property key. Keep that exact reference for
// the eventual write, even if guest code changes the key while suspended.
export function beginAssignment(
    expression: AssignExpr | CompoundExpr,
    reference: EvaluationReference,
    readLoc: Location,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): ExpressionStep {
    if (expression.kind === "assign") {
        frames.push({ kind: "assignment-value", expression, reference });
    } else {
        const left = getReferenceValue(context, reference, readLoc);
        if (left.type === "throw") {
            return left;
        }
        if (left.type !== "normal") {
            throw new Error("invalid compound read completion");
        }
        if (skipsRightOperand(expression.op, left.value)) {
            return expressionStep(left.value);
        }
        frames.push({ kind: "compound-value", expression, reference, left: left.value });
    }
    return expressionStep(value, expression.value);
}

function finishAssignment(
    frame: Extract<ReferenceFrame, { kind: "assignment-value" | "compound-value" }>,
    value: Value,
    context: OperationContext,
): ExpressionStep {
    if (frame.kind === "compound-value") {
        const op = frame.expression.op;
        const computed =
            op === "&&" || op === "||" || op === "??"
                ? normal(value)
                : applyBinaryOperator(op, frame.left, value, context, frame.expression.loc);
        if (computed.type === "throw") {
            return computed;
        }
        value = computed.value;
    }
    return completed(putReferenceValue(context, frame.reference, value, frame.expression.loc));
}

function resumeBase(
    frame: Extract<
        ReferenceFrame,
        { kind: "member-base" | "call-base" | "delete-base" | "update-base" | "assignment-base" }
    >,
    value: Value,
    frames: GeneratorExpressionFrame[],
): ExpressionStep {
    if (frame.kind === "member-base") {
        frames.push({ kind: "member-key", expression: frame.expression, base: value });
        return expressionStep(value, frame.expression.key);
    }
    if (frame.kind === "call-base") {
        if (frame.expression.callee.kind !== "member") {
            throw new Error("call base without member");
        }
        frames.push({ kind: "call-key", expression: frame.expression, base: value });
        return expressionStep(value, frame.expression.callee.key);
    }
    if (frame.kind === "delete-base") {
        if (frame.expression.operand.kind !== "member") {
            throw new Error("delete base without member");
        }
        frames.push({ kind: "delete-key", expression: frame.expression, base: value });
        return expressionStep(value, frame.expression.operand.key);
    }
    if (frame.expression.target.kind !== "member") {
        throw new Error("assignment or update base without member");
    }
    if (frame.kind === "update-base") {
        frames.push({ kind: "update-key", expression: frame.expression, base: value });
    } else {
        frames.push({ kind: "assignment-key", expression: frame.expression, base: value });
    }
    return expressionStep(value, frame.expression.target.key);
}

export function resumeReferenceExpression(
    frame: ReferenceFrame,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
    strict: boolean,
): ExpressionStep {
    if (frame.kind === "assignment-value" || frame.kind === "compound-value") {
        return finishAssignment(frame, value, context);
    }
    if (frame.kind === "member-key" || frame.kind === "call-key") {
        const loc = frame.kind === "call-key" ? frame.expression.callee.loc : frame.expression.loc;
        const result = completed(
            getReferenceValue(
                context,
                { kind: "property", base: frame.base, key: value, loc },
                loc,
            ),
        );
        if (result.type === "normal" && frame.kind === "call-key") {
            frames.push({
                kind: "call-target",
                expression: frame.expression,
                receiver: frame.base,
            });
        }
        return result;
    }
    if (frame.kind === "delete-key") {
        const reference = scriptPropertyReference(
            frame.base,
            value,
            frame.expression.operand.loc,
            strict,
        );
        return completed(deleteReferenceValue(context, reference, frame.expression.loc));
    }
    if (frame.kind === "update-key" || frame.kind === "assignment-key") {
        const reference = scriptPropertyReference(
            frame.base,
            value,
            frame.expression.target.loc,
            strict,
        );
        if (frame.kind === "update-key") {
            const node = frame.expression;
            return completed(updateReference(context, reference, node.op, node.prefix, node.loc));
        }
        return beginAssignment(
            frame.expression,
            reference,
            frame.expression.loc,
            value,
            frames,
            context,
        );
    }
    return resumeBase(frame, value, frames);
}
