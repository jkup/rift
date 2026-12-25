import { GuestTypedArray } from "../typed-array-object.js";
import { validateTypedArray, typedInteger } from "../typed-array-operations.js";
import {
    allocateBuffer,
    chargeBufferBytes,
    copyBufferBytes,
    moveBufferBytes,
} from "../binary-buffer.js";
import { elementSize, isBigIntElement, readElement, writeElement } from "../binary-elements.js";
import { lengthOfArrayLike } from "../array-like.js";
import { toObject } from "../object-conversion.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function setFromTypedArray(
    target: GuestTypedArray,
    targetLength: number,
    offset: number,
    source: GuestTypedArray,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (source.viewByteLength() < 0) {
        return languageFailure(
            context.realm,
            "TypeError",
            "source typed array is out of bounds",
            loc,
        );
    }
    const length = source.elementLength;
    if (offset === Infinity || offset + length > targetLength) {
        return languageFailure(context.realm, "RangeError", "source exceeds typed array", loc);
    }
    if (isBigIntElement(source.elementKind) !== isBigIntElement(target.elementKind)) {
        return languageFailure(context.realm, "TypeError", "typed array content types differ", loc);
    }
    const sourceWidth = elementSize(source.elementKind),
        targetWidth = elementSize(target.elementKind);
    const charged = chargeBufferBytes(length * targetWidth, context, loc);
    if (charged.type === "throw") {
        return charged;
    }
    const targetOffset = target.byteOffset + offset * targetWidth;
    if (source.elementKind === target.elementKind) {
        // There are no guest calls during this copy. Memmove preserves the same
        // bytes as a snapshot, including NaN payloads, without allocating one.
        moveBufferBytes(
            target.buffer,
            targetOffset,
            source.buffer,
            source.byteOffset,
            length * targetWidth,
        );
        return normal();
    }
    let buffer = source.buffer,
        sourceOffset = source.byteOffset;
    if (buffer === target.buffer) {
        const snapshot = allocateBuffer(
            context.realm.binary.arrayBufferPrototype,
            length * sourceWidth,
            null,
            context,
            loc,
        );
        if (snapshot.type === "throw") {
            return snapshot;
        }
        copyBufferBytes(snapshot.value, 0, buffer, sourceOffset, length * sourceWidth);
        buffer = snapshot.value;
        sourceOffset = 0;
    }
    for (let index = 0; index < length; index++) {
        const value = readElement(
            buffer.data,
            sourceOffset + index * sourceWidth,
            source.elementKind,
            true,
        );
        writeElement(
            target.buffer.data,
            targetOffset + index * targetWidth,
            target.elementKind,
            value,
            true,
        );
    }
    return normal();
}

function setFromArrayLike(
    target: GuestTypedArray,
    targetLength: number,
    offset: number,
    source: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const boxed = toObject(source, context, loc);
    if (boxed.type === "throw") {
        return boxed;
    }
    const length = lengthOfArrayLike(boxed.value, context, loc);
    if (length.type === "throw") {
        return length;
    }
    if (offset === Infinity || offset + length.value > targetLength) {
        return languageFailure(context.realm, "RangeError", "source exceeds typed array", loc);
    }
    for (let index = 0; index < length.value; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const value = boxed.value.internalGet(
            String(index),
            { kind: "object", object: boxed.value },
            context,
            loc,
        );
        if (value.type === "throw") {
            return value;
        }
        const written = target.writeIndex(offset + index, value.value, context, loc);
        if (written.type === "throw") {
            return written;
        }
    }
    return normal();
}

export function typedArraySet(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestTypedArray)) {
        return languageFailure(context.realm, "TypeError", "receiver is not a typed array", loc);
    }
    // Only immutability is checked before offset coercion. Detached or
    // out-of-bounds receivers still give a negative offset error precedence.
    if (receiver.object.buffer.immutable) {
        return languageFailure(context.realm, "TypeError", "immutable ArrayBuffer", loc);
    }
    const offset = typedInteger(args.length < 2 ? UNDEFINED : args[1], context, loc);
    if (offset.type === "throw") {
        return offset;
    }
    if (offset.value < 0) {
        return languageFailure(context.realm, "RangeError", "negative typed array offset", loc);
    }
    const checked = validateTypedArray(receiver, context, loc);
    if (checked.type === "throw") {
        return checked;
    }
    const target = checked.value,
        length = target.elementLength;
    const source = args.length === 0 ? UNDEFINED : args[0];
    if (source.kind === "object" && source.object instanceof GuestTypedArray) {
        return setFromTypedArray(target, length, offset.value, source.object, context, loc);
    }
    return setFromArrayLike(target, length, offset.value, source, context, loc);
}
