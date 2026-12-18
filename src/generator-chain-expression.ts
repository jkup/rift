import {
    deleteReferenceValue,
    expressionValue,
    privateReference,
    referenceCallReceiver,
    scriptPropertyReference,
    type ExpressionResult,
} from "./evaluation-reference.js";
import {
    beginCallArguments,
    expressionStep,
    type ExpressionStep,
    type GeneratorExpressionFrame,
} from "./generator-expression.js";
import type { PrivateEnvironment } from "./private-names.js";
import { normal, UNDEFINED, type Value, type OperationContext } from "./runtime.js";

type ChainFrame = Extract<
    GeneratorExpressionFrame,
    {
        kind:
            | "chain-base-value"
            | "chain-called"
            | "chain-reference-base"
            | "chain-reference-key"
            | "chain-key"
            | "chain-step";
    }
>;
type ChainStep = Extract<ChainFrame, { kind: "chain-step" }>;

function scheduleLink(
    frames: GeneratorExpressionFrame[],
    frame: ChainFrame,
    index: number,
    result: ExpressionResult,
): void {
    frames.push({
        kind: "chain-step",
        expression: frame.expression,
        consumer: frame.consumer,
        index,
        result,
    });
}

// Keep a reference through parenthesized chains. Reading it too early would
// lose the call receiver or invoke a getter during delete.
function finishChain(
    frame: ChainStep,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): ExpressionStep {
    const consumer = frame.consumer;
    if (consumer.kind === "chain") {
        frames.push({
            kind: "chain-step",
            expression: consumer.expression,
            consumer: consumer.consumer,
            index: 0,
            result: frame.result,
        });
        return expressionStep(value);
    }
    if (consumer.kind === "delete") {
        const result =
            frame.result.type === "reference"
                ? deleteReferenceValue(context, frame.result.reference, consumer.expression.loc)
                : normal({ kind: "boolean", value: true });
        if (result.type === "throw") {
            return result;
        }
        if (result.type !== "normal") {
            throw new Error("invalid chain deletion completion");
        }
        return expressionStep(result.value);
    }
    const result = expressionValue(context, frame.result, frame.expression.loc);
    if (result.type === "throw") {
        return result;
    }
    if (result.type !== "normal") {
        throw new Error("invalid chain result completion");
    }
    if (consumer.kind === "call") {
        frames.push({
            kind: "call-target",
            expression: consumer.expression,
            receiver: referenceCallReceiver(frame.result),
        });
    }
    return expressionStep(result.value);
}

function advanceLink(
    frame: ChainStep,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
    environment: PrivateEnvironment | null,
): ExpressionStep {
    const link = frame.expression.links[frame.index];
    const budget = context.tick(link.loc);
    if (budget.type === "throw") {
        return budget;
    }
    const base = expressionValue(context, frame.result, link.loc);
    if (base.type === "throw") {
        return base;
    }
    if (base.type !== "normal") {
        throw new Error("invalid chain link completion");
    }
    if (link.optional && (base.value.kind === "null" || base.value.kind === "undefined")) {
        scheduleLink(frames, frame, frame.expression.links.length, {
            type: "value",
            value: UNDEFINED,
        });
        return expressionStep(value);
    }
    const index = frame.index + 1;
    if (link.kind === "member") {
        if (link.key.kind === "private-name") {
            const result = privateReference(
                context,
                environment,
                base.value,
                link.key.name,
                link.key.loc,
            );
            if (result.type === "abrupt") {
                if (result.completion.type === "throw") {
                    return result.completion;
                }
                throw new Error("invalid private reference completion");
            }
            scheduleLink(frames, frame, index, result);
            return expressionStep(value);
        }
        frames.push({
            kind: "chain-key",
            expression: frame.expression,
            consumer: frame.consumer,
            index,
            base: base.value,
        });
        return expressionStep(value, link.key);
    }
    const receiver = referenceCallReceiver(frame.result);
    if (link.args.length === 0) {
        const called = context.call(base.value, receiver, [], link.loc);
        if (called.type === "throw") {
            return called;
        }
        scheduleLink(frames, frame, index, { type: "value", value: called.value });
        return expressionStep(value);
    }
    frames.push({
        kind: "chain-called",
        expression: frame.expression,
        consumer: frame.consumer,
        index,
    });
    return expressionStep(value, beginCallArguments(frames, link, base.value, receiver, false));
}

export function resumeChainExpression(
    frame: ChainFrame,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
    strict: boolean,
    environment: PrivateEnvironment | null,
): ExpressionStep {
    if (frame.kind === "chain-step") {
        if (frame.index === frame.expression.links.length) {
            return finishChain(frame, value, frames, context);
        }
        return advanceLink(frame, value, frames, context, environment);
    }
    if (frame.kind === "chain-reference-base") {
        if (frame.expression.base.kind !== "member") {
            throw new Error("invalid chain member base");
        }
        frames.push({
            kind: "chain-reference-key",
            expression: frame.expression,
            consumer: frame.consumer,
            base: value,
        });
        return expressionStep(value, frame.expression.base.key);
    }
    if (frame.kind === "chain-key" || frame.kind === "chain-reference-key") {
        const index = frame.kind === "chain-key" ? frame.index : 0;
        const loc = index === 0 ? frame.expression.base.loc : frame.expression.links[index - 1].loc;
        const reference = scriptPropertyReference(frame.base, value, loc, strict);
        scheduleLink(frames, frame, index, { type: "reference", reference });
    } else {
        const index = frame.kind === "chain-called" ? frame.index : 0;
        scheduleLink(frames, frame, index, { type: "value", value });
    }
    return expressionStep(value);
}
