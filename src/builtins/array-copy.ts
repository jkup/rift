import { isGuestArray } from "../object-brand.js";
import { createArrayWithLength, defineResultElement } from "../array-create.js";
import { wellKnownIsConcatSpreadable } from "../symbols.js";
import type { Location } from "../syntax.js";
import type { Realm } from "../realm.js";
import { toObject } from "../object-conversion.js";
import {
    arrayLikeReceiver,
    lengthOfArrayLike,
    readPresentElement,
    toRelativeIndex,
} from "../array-like.js";
import { arrayRange, copyArrayRange, spliceRange } from "./array-range.js";
import { arraySpeciesCreate } from "../array-species.js";
import { numberToString } from "../conversion.js";
import {
    languageFailure,
    normal,
    truthy,
    UNDEFINED,
    type Value,
    type OperationContext,
    type ValueCompletion,
    type InternalBooleanCompletion,
} from "../runtime.js";

export function registerArraySlice(realm: Realm): void {
    realm.registerBuiltin(realm.arrayPrototype, "slice", 2, (receiver, args, context, loc) => {
        const source = arrayLikeReceiver(receiver, context, loc);
        if (source.type === "throw") {
            return source;
        }
        const range = arrayRange(
            args.length === 0 ? UNDEFINED : args[0],
            args.length < 2 ? UNDEFINED : args[1],
            source.length,
            context,
            loc,
        );
        if (range.type === "throw") {
            return range;
        }
        return copyArrayRange("slice", source.object, range.start, range.count, context, loc);
    });
}

function isConcatSpreadable(
    value: Value,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (value.kind !== "object") {
        return { type: "normal", value: false };
    }
    const spreadable = value.object.internalGet(wellKnownIsConcatSpreadable, value, context, loc);
    if (spreadable.type === "throw") {
        return spreadable;
    }
    return spreadable.value.kind === "undefined"
        ? isGuestArray(value, context, loc)
        : { type: "normal", value: truthy(spreadable.value) };
}

export function registerArrayConcat(realm: Realm): void {
    realm.registerBuiltin(
        realm.arrayPrototype,
        "concat",
        1,
        (receiver, args, context, loc): ValueCompletion => {
            const boxed = toObject(receiver, context, loc);
            if (boxed.type === "throw") {
                return boxed;
            }
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            const created = arraySpeciesCreate(boxed.value, 0, "concat", context, loc);
            if (created.type === "throw") {
                return created;
            }
            const result = created.value;
            let nextIndex = 0;
            // Visit the boxed receiver first without allocating a second argument list.
            for (let index = -1; index < args.length; index++) {
                const step = context.tick(loc);
                if (step.type === "throw") {
                    return step;
                }
                const item: Value =
                    index < 0 ? { kind: "object", object: boxed.value } : args[index];
                const spreadable = isConcatSpreadable(item, context, loc);
                if (spreadable.type === "throw") {
                    return spreadable;
                }
                if (!spreadable.value) {
                    if (nextIndex >= 9007199254740991) {
                        return languageFailure(
                            context.realm,
                            "TypeError",
                            "concat exceeds maximum array-like length",
                            loc,
                        );
                    }
                    const defined = defineResultElement(result, nextIndex++, item, context, loc);
                    if (defined.type === "throw") {
                        return defined;
                    }
                    continue;
                }
                if (item.kind !== "object") {
                    throw new Error("spreadable object invariant");
                }
                const length = lengthOfArrayLike(item.object, context, loc);
                if (length.type === "throw") {
                    return length;
                }
                if (nextIndex + length.value > 9007199254740991) {
                    return languageFailure(
                        context.realm,
                        "TypeError",
                        "concat exceeds maximum array-like length",
                        loc,
                    );
                }
                for (let sourceIndex = 0; sourceIndex < length.value; sourceIndex++) {
                    const iteration = context.tick(loc);
                    if (iteration.type === "throw") {
                        return iteration;
                    }
                    const key = numberToString(sourceIndex);
                    const element = readPresentElement(item.object, key, context, loc);
                    if (element.type === "throw") {
                        return element;
                    }
                    if (element.value !== null) {
                        const defined = defineResultElement(
                            result,
                            nextIndex,
                            element.value,
                            context,
                            loc,
                        );
                        if (defined.type === "throw") {
                            return defined;
                        }
                    }
                    nextIndex++;
                }
            }
            const length = result.set("length", { kind: "number", value: nextIndex }, context, loc);
            return length.type === "throw" ? length : normal({ kind: "object", object: result });
        },
    );
}

export function registerArrayToReversed(realm: Realm): void {
    realm.registerBuiltin(
        realm.arrayPrototype,
        "toReversed",
        0,
        (receiver, _args, context, loc): ValueCompletion => {
            const source = arrayLikeReceiver(receiver, context, loc);
            if (source.type === "throw") {
                return source;
            }
            const created = createArrayWithLength(source.length, context, loc);
            if (created.type === "throw") {
                return created;
            }
            for (let index = 0; index < source.length; index++) {
                const step = context.tick(loc);
                if (step.type === "throw") {
                    return step;
                }
                const value = source.object.internalGet(
                    numberToString(source.length - index - 1),
                    { kind: "object", object: source.object },
                    context,
                    loc,
                );
                if (value.type === "throw") {
                    return value;
                }
                const defined = defineResultElement(
                    created.value,
                    index,
                    value.value,
                    context,
                    loc,
                );
                if (defined.type === "throw") {
                    return defined;
                }
            }
            return normal({ kind: "object", object: created.value });
        },
    );
}

export function registerArrayToSpliced(realm: Realm): void {
    realm.registerBuiltin(
        realm.arrayPrototype,
        "toSpliced",
        2,
        (receiver, args, context, loc): ValueCompletion => {
            const source = arrayLikeReceiver(receiver, context, loc);
            if (source.type === "throw") {
                return source;
            }
            const range = spliceRange("toSpliced", args, source.length, context, loc);
            if (range.type === "throw") {
                return range;
            }
            const { start, deleteCount, insertCount, nextLength } = range;
            const created = createArrayWithLength(nextLength, context, loc);
            if (created.type === "throw") {
                return created;
            }
            for (let index = 0; index < nextLength; index++) {
                const step = context.tick(loc);
                if (step.type === "throw") {
                    return step;
                }
                let value: Value;
                if (index >= start && index < start + insertCount) {
                    value = args[index - start + 2];
                } else {
                    const sourceIndex = index < start ? index : index - insertCount + deleteCount;
                    const read = source.object.internalGet(
                        numberToString(sourceIndex),
                        { kind: "object", object: source.object },
                        context,
                        loc,
                    );
                    if (read.type === "throw") {
                        return read;
                    }
                    value = read.value;
                }
                const defined = defineResultElement(created.value, index, value, context, loc);
                if (defined.type === "throw") {
                    return defined;
                }
            }
            return normal({ kind: "object", object: created.value });
        },
    );
}

export function registerArrayWith(realm: Realm): void {
    realm.registerBuiltin(
        realm.arrayPrototype,
        "with",
        2,
        (receiver, args, context, loc): ValueCompletion => {
            const source = arrayLikeReceiver(receiver, context, loc);
            if (source.type === "throw") {
                return source;
            }
            const relative = toRelativeIndex(
                args.length === 0 ? UNDEFINED : args[0],
                source.length,
                context,
                loc,
            );
            if (relative.type === "throw") {
                return relative;
            }
            const selected = relative.value;
            if (selected < 0 || selected >= source.length) {
                return languageFailure(
                    context.realm,
                    "RangeError",
                    "with index is out of range",
                    loc,
                );
            }
            const created = createArrayWithLength(source.length, context, loc);
            if (created.type === "throw") {
                return created;
            }
            const replacement = args.length < 2 ? UNDEFINED : args[1];
            for (let index = 0; index < source.length; index++) {
                const step = context.tick(loc);
                if (step.type === "throw") {
                    return step;
                }
                let value = replacement;
                if (index !== selected) {
                    const read = source.object.internalGet(
                        numberToString(index),
                        { kind: "object", object: source.object },
                        context,
                        loc,
                    );
                    if (read.type === "throw") {
                        return read;
                    }
                    value = read.value;
                }
                const defined = defineResultElement(created.value, index, value, context, loc);
                if (defined.type === "throw") {
                    return defined;
                }
            }
            return normal({ kind: "object", object: created.value });
        },
    );
}
