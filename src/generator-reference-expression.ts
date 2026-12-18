import {
    deleteReferenceValue,
    getReferenceValue,
    referenceCallReceiver,
    scriptPropertyReference,
    updateReference,
    type EvaluationReference,
} from "./evaluation-reference.js";
import { prepareAssignment, finishAssignment } from "./assignment.js";
import {
    expressionStep,
    type ExpressionStep,
    type SuperPropertyOperation,
    type GeneratorExpressionFrame,
} from "./generator-expression.js";
import type { Completion, OperationContext, Value } from "./runtime.js";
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

export function beginAssignment(
    expression: AssignExpr | CompoundExpr,
    reference: EvaluationReference,
    readLoc: Location,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): ExpressionStep {
    const prepared = prepareAssignment(expression, reference, readLoc, context);
    if (prepared.type !== "pending") {
        return completed(prepared);
    }
    frames.push(prepared.assignment);
    return expressionStep(value, expression.value);
}

export function resumePropertyOperation(
    operation: SuperPropertyOperation,
    reference: EvaluationReference,
    loc: Location,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): ExpressionStep {
    if (operation.kind === "chain") {
        frames.push({
            kind: "chain-step",
            expression: operation.expression,
            consumer: operation.consumer,
            index: 0,
            result: { type: "reference", reference },
        });
        return expressionStep(value);
    }
    if (operation.kind === "delete") {
        const result = deleteReferenceValue(context, reference, operation.expression.loc);
        if (result.type === "throw") {
            return result;
        }
        throw new Error("super deletion did not throw");
    }
    if (operation.kind === "update") {
        const node = operation.expression;
        return completed(updateReference(context, reference, node.op, node.prefix, node.loc));
    }
    if (operation.kind === "assignment") {
        return beginAssignment(operation.expression, reference, loc, value, frames, context);
    }
    const read = completed(getReferenceValue(context, reference, loc));
    if (read.type === "normal" && operation.kind === "call") {
        frames.push({
            kind: "call-target",
            expression: operation.expression,
            receiver: referenceCallReceiver({ type: "reference", reference }),
        });
    }
    return read;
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
        return completed(finishAssignment(frame, value, context));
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
