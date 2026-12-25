import type { Realm } from "../realm.js";
import { toObject } from "../object-conversion.js";
import {
    arrayLikeReceiver,
    lengthOfArrayLike,
    readPresentElement,
    toClampedIndex,
} from "../array-like.js";
import { numberToString } from "../conversion.js";
import { arrayRange, copyArrayRange, spliceRange } from "./array-range.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type Value,
    type GuestObject,
    type OperationContext,
    type ValueCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function deleteProperty(
    object: GuestObject,
    key: string,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const deleted = object.internalDelete(key, context, loc);
    if (deleted.type === "throw") {
        return deleted;
    }
    if (!deleted.value) {
        return languageFailure(
            context.realm,
            "TypeError",
            "property is not configurable: " + key,
            loc,
        );
    }
    return normal();
}

function writeElement(
    object: GuestObject,
    key: string,
    value: Value | null,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (value === null) {
        return deleteProperty(object, key, context, loc);
    }
    const written = object.set(key, value, context, loc);
    return written.type === "throw" ? written : normal();
}

// Direction is observable through accessors, even when the ranges do not overlap.
// Read each source just before writing (or deleting) the corresponding destination.
function moveRange(
    object: GuestObject,
    from: number,
    to: number,
    count: number,
    order: "forward" | "backward",
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    for (let index = 0; index < count; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const offset = order === "forward" ? index : count - 1 - index;
        const read = readPresentElement(object, numberToString(from + offset), context, loc);
        if (read.type === "throw") {
            return read;
        }
        const written = writeElement(object, numberToString(to + offset), read.value, context, loc);
        if (written.type === "throw") {
            return written;
        }
    }
    return normal();
}

function mutateRange(
    method: "fill" | "copyWithin",
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const boxed = toObject(receiver, context, loc);
    if (boxed.type === "throw") {
        return boxed;
    }
    const object = boxed.value;
    const length = lengthOfArrayLike(object, context, loc);
    if (length.type === "throw") {
        return length;
    }
    const first = args.length === 0 ? UNDEFINED : args[0];
    // Only copyWithin coerces its first argument, before both range indices.
    let target = 0;
    if (method === "copyWithin") {
        const converted = toClampedIndex(first, length.value, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        target = converted.value;
    }
    const range = arrayRange(
        args.length < 2 ? UNDEFINED : args[1],
        args.length < 3 ? UNDEFINED : args[2],
        length.value,
        context,
        loc,
    );
    if (range.type === "throw") {
        return range;
    }
    if (method === "copyWithin") {
        const count = Math.min(range.count, length.value - target);
        const overlap = range.start < target && target < range.start + count;
        const moved = moveRange(
            object,
            range.start,
            target,
            count,
            overlap ? "backward" : "forward",
            context,
            loc,
        );
        if (moved.type === "throw") {
            return moved;
        }
    } else {
        for (let offset = 0; offset < range.count; offset++) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            const written = object.set(numberToString(range.start + offset), first, context, loc);
            if (written.type === "throw") {
                return written;
            }
        }
    }
    return normal({ kind: "object", object });
}

export function registerArrayRangeMutators(realm: Realm): void {
    realm.registerBuiltin(realm.arrayPrototype, "fill", 1, (receiver, args, context, loc) =>
        mutateRange("fill", receiver, args, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "copyWithin", 2, (receiver, args, context, loc) =>
        mutateRange("copyWithin", receiver, args, context, loc),
    );
}

function insertArguments(
    object: GuestObject,
    start: number,
    args: Value[],
    firstArgument: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    let next = start;
    for (let index = firstArgument; index < args.length; index++) {
        const step = context.tick(loc);
        if (step.type === "throw") {
            return step;
        }
        const written = object.set(numberToString(next), args[index], context, loc);
        if (written.type === "throw") {
            return written;
        }
        next++;
    }
    return normal();
}

function addElements(
    method: "push" | "unshift",
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = arrayLikeReceiver(receiver, context, loc);
    if (source.type === "throw") {
        return source;
    }
    const { object, length } = source;
    const next = length + args.length;
    if (next > 9007199254740991) {
        return languageFailure(
            context.realm,
            "TypeError",
            method + " exceeds maximum array-like length",
            loc,
        );
    }
    if (method === "unshift" && args.length > 0) {
        const moved = moveRange(object, 0, args.length, length, "backward", context, loc);
        if (moved.type === "throw") {
            return moved;
        }
    }
    const start = method === "push" ? length : 0;
    const inserted = insertArguments(object, start, args, 0, context, loc);
    if (inserted.type === "throw") {
        return inserted;
    }
    // Set length even for zero arguments. Set is strict regardless of caller mode.
    const written = object.set("length", { kind: "number", value: next }, context, loc);
    return written.type === "throw" ? written : normal({ kind: "number", value: next });
}

function removeElement(
    method: "pop" | "shift",
    receiver: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = arrayLikeReceiver(receiver, context, loc);
    if (source.type === "throw") {
        return source;
    }
    const { object, length } = source;
    if (length === 0) {
        const written = object.set("length", { kind: "number", value: 0 }, context, loc);
        return written.type === "throw" ? written : normal();
    }
    const last = length - 1;
    const key = method === "pop" ? numberToString(last) : "0";
    const element = object.internalGet(key, { kind: "object", object }, context, loc);
    if (element.type === "throw") {
        return element;
    }
    if (method === "shift") {
        const moved = moveRange(object, 1, 0, last, "forward", context, loc);
        if (moved.type === "throw") {
            return moved;
        }
    }
    const deleted = deleteProperty(object, numberToString(last), context, loc);
    if (deleted.type === "throw") {
        return deleted;
    }
    const written = object.set("length", { kind: "number", value: last }, context, loc);
    return written.type === "throw" ? written : element;
}

function reverse(
    receiver: Value,
    _args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = arrayLikeReceiver(receiver, context, loc);
    if (source.type === "throw") {
        return source;
    }
    const { object, length } = source;
    const middle = Math.floor(length / 2);
    for (let lower = 0; lower < middle; lower++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const lowerKey = numberToString(lower);
        const upperKey = numberToString(length - lower - 1);
        const low = readPresentElement(object, lowerKey, context, loc);
        if (low.type === "throw") {
            return low;
        }
        const high = readPresentElement(object, upperKey, context, loc);
        if (high.type === "throw") {
            return high;
        }
        if (low.value === null && high.value === null) {
            continue;
        }
        const lowerWritten = writeElement(object, lowerKey, high.value, context, loc);
        if (lowerWritten.type === "throw") {
            return lowerWritten;
        }
        const upperWritten = writeElement(object, upperKey, low.value, context, loc);
        if (upperWritten.type === "throw") {
            return upperWritten;
        }
    }
    return normal({ kind: "object", object });
}

export function registerArrayMutators(realm: Realm): void {
    realm.registerBuiltin(realm.arrayPrototype, "push", 1, (receiver, args, context, loc) =>
        addElements("push", receiver, args, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "pop", 0, (receiver, _args, context, loc) =>
        removeElement("pop", receiver, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "shift", 0, (receiver, _args, context, loc) =>
        removeElement("shift", receiver, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "unshift", 1, (receiver, args, context, loc) =>
        addElements("unshift", receiver, args, context, loc),
    );
    // Passing reverse directly produces a dynamic this adapter in the pinned
    // ScriptC observation driver. Keep the same full-arity wrapper as above.
    realm.registerBuiltin(realm.arrayPrototype, "reverse", 0, (receiver, args, context, loc) =>
        reverse(receiver, args, context, loc),
    );
}

function splice(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = arrayLikeReceiver(receiver, context, loc);
    if (source.type === "throw") {
        return source;
    }
    const { object, length } = source;
    const range = spliceRange("splice", args, length, context, loc);
    if (range.type === "throw") {
        return range;
    }
    const { start, deleteCount, insertCount, nextLength } = range;
    const deleted = copyArrayRange("splice", object, start, deleteCount, context, loc);
    if (deleted.type === "throw") {
        return deleted;
    }
    if (insertCount !== deleteCount) {
        const tail = start + deleteCount;
        const moved = moveRange(
            object,
            tail,
            start + insertCount,
            length - tail,
            insertCount < deleteCount ? "forward" : "backward",
            context,
            loc,
        );
        if (moved.type === "throw") {
            return moved;
        }
    }
    for (let index = length; index > nextLength; index--) {
        const step = context.tick(loc);
        if (step.type === "throw") {
            return step;
        }
        const removed = deleteProperty(object, numberToString(index - 1), context, loc);
        if (removed.type === "throw") {
            return removed;
        }
    }
    const inserted = insertArguments(object, start, args, 2, context, loc);
    if (inserted.type === "throw") {
        return inserted;
    }
    const written = object.set("length", { kind: "number", value: nextLength }, context, loc);
    return written.type === "throw" ? written : deleted;
}

export function registerArraySplice(realm: Realm): void {
    realm.registerBuiltin(realm.arrayPrototype, "splice", 2, (receiver, args, context, loc) =>
        splice(receiver, args, context, loc),
    );
}
