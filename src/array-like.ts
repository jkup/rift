import type { GuestObject, OperationContext, Value, ThrowCompletion } from "./runtime.js";
import { toObject } from "./object-conversion.js";
import { toPrimitive } from "./primitive-conversion.js";
import type { Location } from "./syntax.js";
import {
    toLength,
    toIntegerOrInfinity,
    numberToString,
    type NumberCompletion,
} from "./conversion.js";

export function createListFromArrayLike(
    object: GuestObject,
    context: OperationContext,
    loc: Location,
): { type: "normal"; values: Value[] } | ThrowCompletion {
    const length = lengthOfArrayLike(object, context, loc);
    if (length.type === "throw") {
        return length;
    }
    const values: Value[] = [];
    for (let index = 0; index < length.value; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const value = object.internalGet(
            numberToString(index),
            { kind: "object", object },
            context,
            loc,
        );
        if (value.type === "throw") {
            return value;
        }
        values.push(value.value);
    }
    return { type: "normal", values };
}

// The caller already has an object; ToObject/primitive boxing is not provided.
export function lengthOfArrayLike(
    object: GuestObject,
    context: OperationContext,
    loc: Location,
): NumberCompletion {
    const length = object.internalGet("length", { kind: "object", object }, context, loc);
    if (length.type === "throw") {
        return length;
    }
    // Save the fetched Value: hooks may replace the source length property.
    const primitive = toPrimitive(length.value, "number", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    return toLength(primitive.value, loc, context.realm);
}

// For array methods that charge an entry step after boxing, before reading length.
// Capture the length once, but leave element access live throughout traversal.
export function arrayLikeReceiver(
    receiver: Value,
    context: OperationContext,
    loc: Location,
): { type: "normal"; object: GuestObject; length: number } | ThrowCompletion {
    const boxed = toObject(receiver, context, loc);
    if (boxed.type === "throw") {
        return boxed;
    }
    const tick = context.tick(loc);
    if (tick.type === "throw") {
        return tick;
    }
    const length = lengthOfArrayLike(boxed.value, context, loc);
    if (length.type === "throw") {
        return length;
    }
    return { type: "normal", object: boxed.value, length: length.value };
}

// Host null marks a hole. A present property whose value is guest undefined
// or null still produces a Value, including when inherited.
export function readPresentElement(
    object: GuestObject,
    key: string,
    context: OperationContext,
    loc: Location,
): { type: "normal"; value: Value | null } | ThrowCompletion {
    const present = object.internalHasProperty(key, loc, context);
    if (present.type === "throw") {
        return present;
    }
    if (!present.value) {
        return { type: "normal", value: null };
    }
    return object.internalGet(key, { kind: "object", object }, context, loc);
}

export function toRelativeIndex(
    value: Value,
    length: number,
    context: OperationContext,
    loc: Location,
): NumberCompletion {
    const primitive = toPrimitive(value, "number", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const integer = toIntegerOrInfinity(primitive.value, loc, context.realm);
    if (integer.type === "throw") {
        return integer;
    }
    return { type: "normal", value: integer.value < 0 ? length + integer.value : integer.value };
}

export function toClampedIndex(
    value: Value,
    length: number,
    context: OperationContext,
    loc: Location,
): NumberCompletion {
    const index = toRelativeIndex(value, length, context, loc);
    if (index.type === "throw") {
        return index;
    }
    return { type: "normal", value: Math.min(Math.max(index.value, 0), length) };
}
