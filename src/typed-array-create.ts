import { GuestArrayBuffer, allocateBuffer, copyBufferBytes } from "./binary-buffer.js";
import {
    elementSize,
    isBigIntElement,
    readElement,
    writeElement,
    type ElementKind,
} from "./binary-elements.js";
import { GuestTypedArray } from "./typed-array-object.js";
import { getPrototypeFromConstructor } from "./constructor-prototype.js";
import { lengthOfArrayLike } from "./array-like.js";
import { toIndex } from "./conversion.js";
import { getIteratorFromMethod, iteratorStepValue } from "./iterator.js";
import { wellKnownIterator } from "./symbols.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type GuestObject,
    type Value,
    type ValueCompletion,
    type OperationContext,
    type ThrowCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

export type TypedArrayCompletion = { type: "normal"; value: GuestTypedArray } | ThrowCompletion;

export function allocateTypedArray(
    proto: GuestObject,
    kind: ElementKind,
    length: number,
    context: OperationContext,
    loc: Location,
): TypedArrayCompletion {
    const buffer = allocateBuffer(
        context.realm.binary.arrayBufferPrototype,
        length * elementSize(kind),
        null,
        context,
        loc,
    );
    if (buffer.type === "throw") {
        return buffer;
    }
    return {
        type: "normal",
        value: new GuestTypedArray(proto, buffer.value, 0, buffer.value.byteLength, kind),
    };
}

function fromBuffer(
    proto: GuestObject,
    kind: ElementKind,
    buffer: GuestArrayBuffer,
    args: Value[],
    context: OperationContext,
    loc: Location,
): TypedArrayCompletion {
    const width = elementSize(kind);
    const offset = toIndex(args.length < 2 ? UNDEFINED : args[1], context, loc);
    if (offset.type === "throw") {
        return offset;
    }
    if (offset.value % width !== 0) {
        return languageFailure(context.realm, "RangeError", "unaligned typed array offset", loc);
    }
    let byteLength: number | null = null;
    if (args.length > 2 && args[2].kind !== "undefined") {
        const length = toIndex(args[2], context, loc);
        if (length.type === "throw") {
            return length;
        }
        byteLength = length.value * width;
    }
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    if (byteLength === null && buffer.maxByteLength === null) {
        if (buffer.byteLength % width !== 0) {
            return languageFailure(
                context.realm,
                "RangeError",
                "unaligned typed array buffer",
                loc,
            );
        }
        byteLength = buffer.byteLength - offset.value;
    }
    if (
        offset.value > buffer.byteLength ||
        (byteLength !== null && offset.value + byteLength > buffer.byteLength)
    ) {
        return languageFailure(context.realm, "RangeError", "typed array exceeds buffer", loc);
    }
    return {
        type: "normal",
        value: new GuestTypedArray(proto, buffer, offset.value, byteLength, kind),
    };
}

function fromTypedArray(
    proto: GuestObject,
    kind: ElementKind,
    source: GuestTypedArray,
    context: OperationContext,
    loc: Location,
): TypedArrayCompletion {
    if (source.viewByteLength() < 0) {
        return languageFailure(context.realm, "TypeError", "typed array is out of bounds", loc);
    }
    const length = source.elementLength;
    const target = allocateTypedArray(proto, kind, length, context, loc);
    if (target.type === "throw") {
        return target;
    }
    if (isBigIntElement(kind) !== isBigIntElement(source.elementKind)) {
        return languageFailure(context.realm, "TypeError", "typed array content types differ", loc);
    }
    if (kind === source.elementKind) {
        copyBufferBytes(
            target.value.buffer,
            0,
            source.buffer,
            source.byteOffset,
            length * elementSize(kind),
        );
    } else {
        for (let index = 0; index < length; index++) {
            const value = readElement(
                source.buffer.data,
                source.byteOffset + index * elementSize(source.elementKind),
                source.elementKind,
                true,
            );
            writeElement(target.value.buffer.data, index * elementSize(kind), kind, value, true);
        }
    }
    return target;
}

function fromElements(
    proto: GuestObject,
    kind: ElementKind,
    source: GuestObject,
    context: OperationContext,
    loc: Location,
): TypedArrayCompletion {
    const input: Value = { kind: "object", object: source };
    const method = source.internalGet(wellKnownIterator, input, context, loc);
    if (method.type === "throw") {
        return method;
    }
    const values: Value[] = [];
    const iterable = method.value.kind !== "undefined" && method.value.kind !== "null";
    let length = 0;
    if (iterable) {
        const iterator = getIteratorFromMethod(input, method.value, context, loc);
        if (iterator.type === "throw") {
            return iterator;
        }
        while (true) {
            const next = iteratorStepValue(iterator.value, context, loc);
            if (next.type === "throw") {
                return next;
            }
            if (next.done) {
                break;
            }
            values.push(next.value);
        }
        length = values.length;
    } else {
        const converted = lengthOfArrayLike(source, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        length = converted.value;
    }
    const target = allocateTypedArray(proto, kind, length, context, loc);
    if (target.type === "throw") {
        return target;
    }
    for (let index = 0; index < length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const value = iterable
            ? normal(values[index])
            : source.internalGet(String(index), input, context, loc);
        if (value.type === "throw") {
            return value;
        }
        const written = target.value.writeIndex(index, value.value, context, loc);
        if (written.type === "throw") {
            return written;
        }
    }
    return target;
}

export function constructTypedArray(
    kind: ElementKind,
    newTarget: GuestObject,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const first = args.length === 0 ? UNDEFINED : args[0];
    let length = 0;
    if (first.kind !== "object") {
        const converted = toIndex(first, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        length = converted.value;
    }
    const proto = getPrototypeFromConstructor(newTarget, { typedArray: kind }, context, loc);
    if (proto.type === "throw") {
        return proto;
    }
    let created: TypedArrayCompletion;
    if (first.kind !== "object") {
        created = allocateTypedArray(proto.value, kind, length, context, loc);
    } else if (first.object instanceof GuestTypedArray) {
        created = fromTypedArray(proto.value, kind, first.object, context, loc);
    } else if (first.object instanceof GuestArrayBuffer) {
        created = fromBuffer(proto.value, kind, first.object, args, context, loc);
    } else {
        created = fromElements(proto.value, kind, first.object, context, loc);
    }
    return created.type === "throw" ? created : normal({ kind: "object", object: created.value });
}
