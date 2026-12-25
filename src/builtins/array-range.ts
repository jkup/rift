import { toClampedIndex, readPresentElement } from "../array-like.js";
import { defineResultElement } from "../array-create.js";
import { arraySpeciesCreate } from "../array-species.js";
import { toPrimitive } from "../primitive-conversion.js";
import { numberToString, toIntegerOrInfinity } from "../conversion.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type GuestObject,
    type OperationContext,
    type ThrowCompletion,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

export function arrayRange(
    startArg: Value,
    endArg: Value,
    length: number,
    context: OperationContext,
    loc: Location,
): { type: "normal"; start: number; count: number } | ThrowCompletion {
    const start = toClampedIndex(startArg, length, context, loc);
    if (start.type === "throw") {
        return start;
    }
    let end = length;
    if (endArg.kind !== "undefined") {
        const converted = toClampedIndex(endArg, length, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        end = converted.value;
    }
    return { type: "normal", start: start.value, count: Math.max(end - start.value, 0) };
}

type SpliceRange = {
    type: "normal";
    start: number;
    deleteCount: number;
    insertCount: number;
    nextLength: number;
};

export function spliceRange(
    method: "splice" | "toSpliced",
    args: Value[],
    length: number,
    context: OperationContext,
    loc: Location,
): SpliceRange | ThrowCompletion {
    const start = toClampedIndex(args.length === 0 ? UNDEFINED : args[0], length, context, loc);
    if (start.type === "throw") {
        return start;
    }
    // A lone start removes the tail. An explicit undefined deleteCount removes nothing.
    let deleteCount = args.length === 0 ? 0 : length - start.value;
    if (args.length > 1) {
        const primitive = toPrimitive(args[1], "number", context, loc);
        if (primitive.type === "throw") {
            return primitive;
        }
        const count = toIntegerOrInfinity(primitive.value, loc, context.realm);
        if (count.type === "throw") {
            return count;
        }
        deleteCount = Math.min(Math.max(count.value, 0), length - start.value);
    }
    const insertCount = Math.max(args.length - 2, 0);
    const nextLength = length - deleteCount + insertCount;
    if (nextLength > 9007199254740991) {
        return languageFailure(
            context.realm,
            "TypeError",
            method + " exceeds maximum array-like length",
            loc,
        );
    }
    return { type: "normal", start: start.value, deleteCount, insertCount, nextLength };
}

// Both slice and splice build their result via species, preserving holes.
// For splice, even the final result length setter must run before moving the tail.
export function copyArrayRange(
    method: "slice" | "splice",
    object: GuestObject,
    start: number,
    count: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const created = arraySpeciesCreate(object, count, method, context, loc);
    if (created.type === "throw") {
        return created;
    }
    const result = created.value;
    const failureMessage = method + " cannot define result element";
    for (let index = 0; index < count; index++) {
        const step = context.tick(loc);
        if (step.type === "throw") {
            return step;
        }
        const element = readPresentElement(object, numberToString(start + index), context, loc);
        if (element.type === "throw") {
            return element;
        }
        if (element.value === null) {
            continue;
        }
        const defined = defineResultElement(
            result,
            index,
            element.value,
            context,
            loc,
            failureMessage,
        );
        if (defined.type === "throw") {
            return defined;
        }
    }
    const resized = result.set("length", { kind: "number", value: count }, context, loc);
    return resized.type === "throw" ? resized : normal({ kind: "object", object: result });
}
