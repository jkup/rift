import type { Realm } from "../realm.js";
import { validateTypedArray, createSameTypedArray } from "../typed-array-operations.js";
import { sortValues } from "../sort-values.js";
import { compareNumeric } from "../numeric.js";
import { toPrimitive } from "../primitive-conversion.js";
import { toNumber, type NumberCompletion } from "../conversion.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function compareTypedElements(
    left: Value,
    right: Value,
    comparator: Value,
    context: OperationContext,
    loc: Location,
): NumberCompletion {
    if (comparator.kind !== "undefined") {
        const called = context.call(comparator, UNDEFINED, [left, right], loc);
        if (called.type === "throw") {
            return called;
        }
        const primitive = toPrimitive(called.value, "number", context, loc);
        if (primitive.type === "throw") {
            return primitive;
        }
        const number = toNumber(primitive.value, loc, context.realm);
        if (number.type === "throw") {
            return number;
        }
        return { type: "normal", value: Number.isNaN(number.value) ? 0 : number.value };
    }
    if (
        (left.kind !== "number" && left.kind !== "bigint") ||
        (right.kind !== "number" && right.kind !== "bigint")
    ) {
        throw new Error("typed array sort requires numeric elements");
    }
    if (left.kind === "number" && right.kind === "number") {
        if (Number.isNaN(left.value)) {
            return { type: "normal", value: Number.isNaN(right.value) ? 0 : 1 };
        }
        if (Number.isNaN(right.value)) {
            return { type: "normal", value: -1 };
        }
        if (left.value === 0 && right.value === 0) {
            const order = Number(Object.is(right.value, -0)) - Number(Object.is(left.value, -0));
            return { type: "normal", value: order };
        }
    }
    const order = compareNumeric(left, right);
    return { type: "normal", value: order === null ? 0 : order };
}

function typedSort(
    copy: boolean,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const comparator = args.length === 0 ? UNDEFINED : args[0];
    if (
        comparator.kind !== "undefined" &&
        (comparator.kind !== "object" || comparator.object.callable === null)
    ) {
        return languageFailure(context.realm, "TypeError", "sort comparator is not callable", loc);
    }
    const checked = validateTypedArray(receiver, context, loc, copy ? "read" : "write");
    if (checked.type === "throw") {
        return checked;
    }
    const source = checked.value,
        length = source.elementLength;
    const target = copy ? createSameTypedArray(source, length, context, loc) : checked;
    if (target.type === "throw") {
        return target;
    }
    const values: Value[] = [];
    for (let index = 0; index < length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        values.push(source.readIndex(index));
    }
    const sorted = sortValues(values, comparator, compareTypedElements, context, loc);
    if (sorted.type === "throw") {
        return sorted;
    }
    for (let index = 0; index < length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const written = target.value.writeIndex(index, sorted.value[index], context, loc);
        if (written.type === "throw") {
            return written;
        }
    }
    return normal({ kind: "object", object: target.value });
}

export function registerTypedArraySort(realm: Realm): void {
    const proto = realm.binary.typedArrayPrototype;
    realm.registerBuiltin(proto, "sort", 1, (receiver, args, context, loc) =>
        typedSort(false, receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "toSorted", 1, (receiver, args, context, loc) =>
        typedSort(true, receiver, args, context, loc),
    );
}
