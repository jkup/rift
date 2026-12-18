import { appendArrayElement, finishArrayLiteral } from "./array-literal.js";
import { appendTemplateSubstitution } from "./template-literal.js";
import {
    expressionStep,
    type ExpressionStep,
    type GeneratorExpressionFrame,
} from "./generator-expression.js";
import type { OperationContext, Value } from "./runtime.js";
import type { ArrayExpr, Expr, ObjectExpr, TemplateExpr } from "./syntax.js";

export function beginLiteral(
    expression: ArrayExpr | ObjectExpr | TemplateExpr,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): Expr | null {
    if (expression.kind === "object") {
        frames.push({
            kind: "object-property",
            expression,
            object: context.realm.createObject(),
            index: 0,
            stage: "next",
            key: null,
        });
        return null;
    }
    if (expression.kind === "template") {
        frames.push({
            kind: "template-substitution",
            expression,
            index: 0,
            text: expression.strings[0],
        });
        return expression.expressions[0];
    }
    frames.push({
        kind: "array-element",
        expression,
        object: context.realm.createArray(),
        index: -1,
        nextIndex: 0,
    });
    return null;
}

export function resumeTemplate(
    frame: Extract<GeneratorExpressionFrame, { kind: "template-substitution" }>,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): ExpressionStep {
    const result = appendTemplateSubstitution(
        frame.expression,
        frame.index,
        frame.text,
        value,
        context,
    );
    if (result.type === "throw") {
        return result;
    }
    frame.text = result.value;
    frame.index++;
    if (frame.index === frame.expression.expressions.length) {
        return expressionStep({ kind: "string", value: frame.text });
    }
    frames.push(frame);
    return expressionStep(value, frame.expression.expressions[frame.index]);
}

// Spread can consume many output slots for one source element. Holes consume
// a slot and a budget tick without defining an own property.
export function resumeArray(
    frame: Extract<GeneratorExpressionFrame, { kind: "array-element" }>,
    value: Value,
    frames: GeneratorExpressionFrame[],
    context: OperationContext,
): ExpressionStep {
    if (frame.index >= 0) {
        const element = frame.expression.elements[frame.index];
        if (element === null) {
            throw new Error("suspended array hole");
        }
        const appended = appendArrayElement(
            frame.object,
            frame.nextIndex,
            value,
            element.kind === "spread",
            context,
            element.kind === "spread" ? element.loc : frame.expression.loc,
        );
        if (appended.type === "throw") {
            return appended;
        }
        frame.nextIndex = appended.index;
    }
    while (++frame.index < frame.expression.elements.length) {
        const budget = context.tick(frame.expression.loc);
        if (budget.type === "throw") {
            return budget;
        }
        const element = frame.expression.elements[frame.index];
        if (element === null) {
            frame.nextIndex++;
            continue;
        }
        frames.push(frame);
        return expressionStep(value, element.kind === "spread" ? element.expression : element);
    }

    const finished = finishArrayLiteral(
        frame.object,
        frame.nextIndex,
        context,
        frame.expression.loc,
    );
    if (finished.type === "throw") {
        return finished;
    }
    return expressionStep(finished.value);
}
