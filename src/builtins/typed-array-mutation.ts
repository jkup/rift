import type { Realm } from "../realm.js";
import { validateTypedArray } from "../typed-array-operations.js";
import { chargeBufferBytes, moveBufferBytes } from "../binary-buffer.js";
import { convertElement, elementSize, writeElement } from "../binary-elements.js";
import { toClampedIndex } from "../array-like.js";
import { typedArraySet } from "./typed-array-set.js";
import {
    normal,
    UNDEFINED,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function fill(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const checked = validateTypedArray(receiver, context, loc, "write");
    if (checked.type === "throw") {
        return checked;
    }
    const array = checked.value,
        length = array.elementLength;
    const value = convertElement(
        array.elementKind,
        args.length === 0 ? UNDEFINED : args[0],
        context,
        loc,
    );
    if (value.type === "throw") {
        return value;
    }
    const start = toClampedIndex(args.length < 2 ? UNDEFINED : args[1], length, context, loc);
    if (start.type === "throw") {
        return start;
    }
    const end =
        args.length < 3 || args[2].kind === "undefined"
            ? { type: "normal" as const, value: length }
            : toClampedIndex(args[2], length, context, loc);
    if (end.type === "throw") {
        return end;
    }
    const valid = validateTypedArray(receiver, context, loc);
    if (valid.type === "throw") {
        return valid;
    }
    const limit = Math.min(end.value, array.elementLength),
        width = elementSize(array.elementKind);
    const charged = chargeBufferBytes(Math.max(limit - start.value, 0) * width, context, loc);
    if (charged.type === "throw") {
        return charged;
    }
    for (let index = start.value; index < limit; index++) {
        writeElement(
            array.buffer.data,
            array.byteOffset + index * width,
            array.elementKind,
            value.value,
            true,
        );
    }
    return normal(receiver);
}

function copyWithin(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const checked = validateTypedArray(receiver, context, loc, "write");
    if (checked.type === "throw") {
        return checked;
    }
    const array = checked.value,
        length = array.elementLength;
    const target = toClampedIndex(args.length === 0 ? UNDEFINED : args[0], length, context, loc);
    if (target.type === "throw") {
        return target;
    }
    const start = toClampedIndex(args.length < 2 ? UNDEFINED : args[1], length, context, loc);
    if (start.type === "throw") {
        return start;
    }
    const end =
        args.length < 3 || args[2].kind === "undefined"
            ? { type: "normal" as const, value: length }
            : toClampedIndex(args[2], length, context, loc);
    if (end.type === "throw") {
        return end;
    }
    let count = Math.min(end.value - start.value, length - target.value);
    if (count > 0) {
        const valid = validateTypedArray(receiver, context, loc);
        if (valid.type === "throw") {
            return valid;
        }
        count = Math.max(
            0,
            Math.min(count, array.elementLength - start.value, array.elementLength - target.value),
        );
        const width = elementSize(array.elementKind);
        const charged = chargeBufferBytes(count * width, context, loc);
        if (charged.type === "throw") {
            return charged;
        }
        moveBufferBytes(
            array.buffer,
            array.byteOffset + target.value * width,
            array.buffer,
            array.byteOffset + start.value * width,
            count * width,
        );
    }
    return normal(receiver);
}

function reverse(receiver: Value, context: OperationContext, loc: Location): ValueCompletion {
    const checked = validateTypedArray(receiver, context, loc, "write");
    if (checked.type === "throw") {
        return checked;
    }
    const array = checked.value,
        length = array.elementLength,
        width = elementSize(array.elementKind);
    const charged = chargeBufferBytes(length * width, context, loc);
    if (charged.type === "throw") {
        return charged;
    }
    for (let lower = 0; lower < Math.floor(length / 2); lower++) {
        const low = array.byteOffset + lower * width,
            high = array.byteOffset + (length - lower - 1) * width;
        for (let byte = 0; byte < width; byte++) {
            const saved = array.buffer.bytes[low + byte];
            array.buffer.bytes[low + byte] = array.buffer.bytes[high + byte];
            array.buffer.bytes[high + byte] = saved;
        }
    }
    return normal(receiver);
}

export function registerTypedArrayMutators(realm: Realm): void {
    const proto = realm.binary.typedArrayPrototype;
    realm.registerBuiltin(proto, "set", 1, (receiver, args, context, loc) =>
        typedArraySet(receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "fill", 1, (receiver, args, context, loc) =>
        fill(receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "copyWithin", 2, (receiver, args, context, loc) =>
        copyWithin(receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "reverse", 0, (receiver, _args, context, loc) =>
        reverse(receiver, context, loc),
    );
}
