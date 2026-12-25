import type { Realm } from "../realm.js";
import { GuestTypedArray } from "../typed-array-object.js";
import {
    validateTypedArray,
    typedArraySpeciesCreate,
    createSameTypedArray,
    typedInteger,
} from "../typed-array-operations.js";
import { chargeBufferBytes, copyBufferBytes } from "../binary-buffer.js";
import { convertElement, elementSize } from "../binary-elements.js";
import { toClampedIndex } from "../array-like.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function copyElements(
    source: GuestTypedArray,
    start: number,
    target: GuestTypedArray,
    count: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (source.elementKind === target.elementKind) {
        const width = elementSize(source.elementKind);
        const charged = chargeBufferBytes(count * width, context, loc);
        if (charged.type === "throw") {
            return charged;
        }
        // Slice's species can return an overlapping view. Its specified forward
        // reads/writes differ from set's snapshot semantics for that case.
        copyBufferBytes(
            target.buffer,
            target.byteOffset,
            source.buffer,
            source.byteOffset + start * width,
            count * width,
        );
    } else {
        for (let index = 0; index < count; index++) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            const written = target.writeIndex(index, source.readIndex(start + index), context, loc);
            if (written.type === "throw") {
                return written;
            }
        }
    }
    return normal({ kind: "object", object: target });
}

function slice(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const checked = validateTypedArray(receiver, context, loc);
    if (checked.type === "throw") {
        return checked;
    }
    const array = checked.value,
        length = array.elementLength;
    const start = toClampedIndex(args.length === 0 ? UNDEFINED : args[0], length, context, loc);
    if (start.type === "throw") {
        return start;
    }
    const end =
        args.length < 2 || args[1].kind === "undefined"
            ? { type: "normal" as const, value: length }
            : toClampedIndex(args[1], length, context, loc);
    if (end.type === "throw") {
        return end;
    }
    const count = Math.max(end.value - start.value, 0);
    const target = typedArraySpeciesCreate(
        array,
        [{ kind: "number", value: count }],
        context,
        loc,
        "write",
    );
    if (target.type === "throw") {
        return target;
    }
    if (count === 0) {
        return normal({ kind: "object", object: target.value });
    }
    const valid = validateTypedArray(receiver, context, loc);
    if (valid.type === "throw") {
        return valid;
    }
    const remaining = Math.max(Math.min(end.value, array.elementLength) - start.value, 0);
    return copyElements(array, start.value, target.value, remaining, context, loc);
}

function subarray(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestTypedArray)) {
        return languageFailure(context.realm, "TypeError", "receiver is not a typed array", loc);
    }
    const array = receiver.object,
        length = array.elementLength;
    const start = toClampedIndex(args.length === 0 ? UNDEFINED : args[0], length, context, loc);
    if (start.type === "throw") {
        return start;
    }
    const offset = array.byteOffset + start.value * elementSize(array.elementKind);
    const constructorArgs: Value[] = [
        { kind: "object", object: array.buffer },
        { kind: "number", value: offset },
    ];
    if (array.fixedByteLength !== null || (args.length > 1 && args[1].kind !== "undefined")) {
        const end =
            args.length < 2 || args[1].kind === "undefined"
                ? { type: "normal" as const, value: length }
                : toClampedIndex(args[1], length, context, loc);
        if (end.type === "throw") {
            return end;
        }
        constructorArgs.push({ kind: "number", value: Math.max(end.value - start.value, 0) });
    }
    const target = typedArraySpeciesCreate(array, constructorArgs, context, loc, "read");
    return target.type === "throw" ? target : normal({ kind: "object", object: target.value });
}

function reversed(receiver: Value, context: OperationContext, loc: Location): ValueCompletion {
    const checked = validateTypedArray(receiver, context, loc);
    if (checked.type === "throw") {
        return checked;
    }
    const array = checked.value,
        length = array.elementLength;
    const target = createSameTypedArray(array, length, context, loc);
    if (target.type === "throw") {
        return target;
    }
    for (let index = 0; index < length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const written = target.value.writeIndex(
            index,
            array.readIndex(length - index - 1),
            context,
            loc,
        );
        if (written.type === "throw") {
            return written;
        }
    }
    return normal({ kind: "object", object: target.value });
}

function withValue(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const checked = validateTypedArray(receiver, context, loc);
    if (checked.type === "throw") {
        return checked;
    }
    const array = checked.value,
        length = array.elementLength;
    const integer = typedInteger(args.length === 0 ? UNDEFINED : args[0], context, loc);
    if (integer.type === "throw") {
        return integer;
    }
    const index = integer.value < 0 ? length + integer.value : integer.value;
    const value = convertElement(
        array.elementKind,
        args.length < 2 ? UNDEFINED : args[1],
        context,
        loc,
    );
    if (value.type === "throw") {
        return value;
    }
    if (!array.validIndex(index)) {
        return languageFailure(
            context.realm,
            "RangeError",
            "typed array index is out of range",
            loc,
        );
    }
    const target = createSameTypedArray(array, length, context, loc);
    if (target.type === "throw") {
        return target;
    }
    for (let at = 0; at < length; at++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const source = at === index ? value.value : array.readIndex(at);
        const written = target.value.writeIndex(at, source, context, loc);
        if (written.type === "throw") {
            return written;
        }
    }
    return normal({ kind: "object", object: target.value });
}

export function registerTypedArrayCopies(realm: Realm): void {
    const proto = realm.binary.typedArrayPrototype;
    realm.registerBuiltin(proto, "slice", 2, (receiver, args, context, loc) =>
        slice(receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "subarray", 2, (receiver, args, context, loc) =>
        subarray(receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "toReversed", 0, (receiver, _args, context, loc) =>
        reversed(receiver, context, loc),
    );
    realm.registerBuiltin(proto, "with", 2, (receiver, args, context, loc) =>
        withValue(receiver, args, context, loc),
    );
}
