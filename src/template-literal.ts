import { toString } from "./conversion.js";
import { toPrimitive } from "./primitive-conversion.js";
import type { OperationContext, ThrowCompletion, Value } from "./runtime.js";
import { stringConcat } from "./strings.js";
import type { TemplateExpr } from "./syntax.js";

// Finish conversion before the next substitution can run guest code.
export function appendTemplateSubstitution(
    expression: TemplateExpr,
    index: number,
    text: string,
    value: Value,
    context: OperationContext,
): { type: "normal"; value: string } | ThrowCompletion {
    const loc = expression.expressions[index].loc;
    const primitive = toPrimitive(value, "string", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const converted = toString(primitive.value, loc, context.realm);
    if (converted.type === "throw") {
        return converted;
    }
    return {
        type: "normal",
        value: stringConcat(stringConcat(text, converted.value), expression.strings[index + 1]),
    };
}
