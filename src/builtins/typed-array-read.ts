import type { Realm } from "../realm.js";
import { validateTypedArray, typedInteger } from "../typed-array-operations.js";
import { GuestArrayIterator, type ArrayIterationKind } from "../array-iterator.js";
import { toClampedIndex } from "../array-like.js";
import { toPrimitive } from "../primitive-conversion.js";
import { toString } from "../conversion.js";
import { joinIndexedProperties } from "./array.js";
import { wellKnownIterator } from "../symbols.js";
import {
    normal,
    UNDEFINED,
    equal,
    sameValueZero,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function typedSearch(
    name: string,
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
    const missing: Value =
        name === "includes" ? { kind: "boolean", value: false } : { kind: "number", value: -1 };
    if (length === 0) {
        return normal(missing);
    }
    const search = args.length === 0 ? UNDEFINED : args[0];
    const from = args.length < 2 ? UNDEFINED : args[1];
    let index = 0;
    const reverse = name === "lastIndexOf";
    if (reverse) {
        const integer =
            args.length < 2
                ? { type: "normal" as const, value: length - 1 }
                : typedInteger(from, context, loc);
        if (integer.type === "throw") {
            return integer;
        }
        index = Math.min(integer.value < 0 ? length + integer.value : integer.value, length - 1);
    } else {
        const converted = toClampedIndex(from, length, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        index = converted.value;
    }
    while (index >= 0 && index < length) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const value = array.readIndex(index);
        if (name === "includes") {
            if (sameValueZero(search, value)) {
                return normal({ kind: "boolean", value: true });
            }
        } else if (array.validIndex(index) && equal(search, value)) {
            return normal({ kind: "number", value: index });
        }
        index += reverse ? -1 : 1;
    }
    return normal(missing);
}

function typedJoin(
    locale: boolean,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const checked = validateTypedArray(receiver, context, loc);
    if (checked.type === "throw") {
        return checked;
    }
    const length = checked.value.elementLength;
    let separator = ",";
    if (!locale && args.length > 0 && args[0].kind !== "undefined") {
        const primitive = toPrimitive(args[0], "string", context, loc);
        if (primitive.type === "throw") {
            return primitive;
        }
        const converted = toString(primitive.value, loc, context.realm);
        if (converted.type === "throw") {
            return converted;
        }
        separator = converted.value;
    }
    return joinIndexedProperties(
        checked.value,
        length,
        separator,
        locale ? "toLocaleString" : null,
        context,
        loc,
    );
}

function registerTypedIterators(realm: Realm): void {
    const methods: { name: string; kind: ArrayIterationKind }[] = [
        { name: "keys", kind: "key" },
        { name: "values", kind: "value" },
        { name: "entries", kind: "key+value" },
    ];
    for (const method of methods) {
        const value = realm.registerBuiltin(
            realm.binary.typedArrayPrototype,
            method.name,
            0,
            (receiver, _args, context, loc) => {
                const checked = validateTypedArray(receiver, context, loc);
                if (checked.type === "throw") {
                    return checked;
                }
                const tick = context.tick(loc);
                if (tick.type === "throw") {
                    return tick;
                }
                return normal({
                    kind: "object",
                    object: new GuestArrayIterator(
                        checked.value,
                        method.kind,
                        context.realm.arrayIteratorPrototype,
                    ),
                });
            },
        );
        if (method.kind === "value") {
            realm.binary.typedArrayPrototype.bootstrapDefine(wellKnownIterator, {
                value,
                writable: true,
                configurable: true,
            });
        }
    }
}

export function registerTypedArrayReads(realm: Realm): void {
    const proto = realm.binary.typedArrayPrototype;
    registerTypedIterators(realm);
    realm.registerBuiltin(proto, "at", 1, (receiver, args, context, loc) => {
        const checked = validateTypedArray(receiver, context, loc);
        if (checked.type === "throw") {
            return checked;
        }
        const length = checked.value.elementLength;
        const integer = typedInteger(args.length === 0 ? UNDEFINED : args[0], context, loc);
        if (integer.type === "throw") {
            return integer;
        }
        const index = integer.value < 0 ? length + integer.value : integer.value;
        if (index < 0 || index >= length) {
            return normal();
        }
        return normal(checked.value.readIndex(index));
    });
    for (const name of ["includes", "indexOf", "lastIndexOf"]) {
        realm.registerBuiltin(proto, name, 1, (receiver, args, context, loc) =>
            typedSearch(name, receiver, args, context, loc),
        );
    }
    realm.registerBuiltin(proto, "join", 1, (receiver, args, context, loc) =>
        typedJoin(false, receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "toLocaleString", 0, (receiver, args, context, loc) =>
        typedJoin(true, receiver, args, context, loc),
    );
    const toStringMethod = realm.arrayPrototype.getOwnProperty("toString");
    if (toStringMethod === undefined || toStringMethod.kind !== "data") {
        throw new Error("missing Array.prototype.toString");
    }
    proto.bootstrapDefine("toString", {
        value: toStringMethod.value,
        writable: true,
        configurable: true,
    });
}
