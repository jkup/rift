import type { Realm } from "../realm.js";
import { validateTypedArray, typedArraySpeciesCreate } from "../typed-array-operations.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    truthy,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function predicateResult(name: string): ValueCompletion {
    if (name === "every" || name === "some") {
        return normal({ kind: "boolean", value: name === "every" });
    }
    if (name === "findIndex" || name === "findLastIndex") {
        return normal({ kind: "number", value: -1 });
    }
    return normal();
}

function iterate(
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
    const callback = args.length === 0 ? UNDEFINED : args[0],
        thisArg = args.length < 2 ? UNDEFINED : args[1];
    if (callback.kind !== "object" || callback.object.callable === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "typed array callback is not callable",
            loc,
        );
    }
    const reverse = name === "findLast" || name === "findLastIndex";
    const indexResult = name === "findIndex" || name === "findLastIndex";
    for (let visited = 0; visited < length; visited++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const index = reverse ? length - 1 - visited : visited;
        const value = array.readIndex(index);
        const called = context.call(
            callback,
            thisArg,
            [value, { kind: "number", value: index }, receiver],
            loc,
        );
        if (called.type === "throw") {
            return called;
        }
        if (name === "forEach") {
            continue;
        }
        const selected = truthy(called.value);
        if (name === "every") {
            if (!selected) {
                return normal({ kind: "boolean", value: false });
            }
            continue;
        }
        if (!selected) {
            continue;
        }
        if (name === "some") {
            return normal({ kind: "boolean", value: true });
        }
        return normal(indexResult ? { kind: "number", value: index } : value);
    }
    return predicateResult(name);
}

function mapOrFilter(
    filter: boolean,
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
    const callback = args.length === 0 ? UNDEFINED : args[0],
        thisArg = args.length < 2 ? UNDEFINED : args[1];
    if (callback.kind !== "object" || callback.object.callable === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "typed array callback is not callable",
            loc,
        );
    }
    const target = filter
        ? null
        : typedArraySpeciesCreate(
              array,
              [{ kind: "number", value: length }],
              context,
              loc,
              "write",
          );
    if (target !== null && target.type === "throw") {
        return target;
    }
    const kept: Value[] = [];
    for (let index = 0; index < length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const value = array.readIndex(index);
        const mapped = context.call(
            callback,
            thisArg,
            [value, { kind: "number", value: index }, receiver],
            loc,
        );
        if (mapped.type === "throw") {
            return mapped;
        }
        if (target !== null) {
            const written = target.value.writeIndex(index, mapped.value, context, loc);
            if (written.type === "throw") {
                return written;
            }
        } else if (truthy(mapped.value)) {
            kept.push(value);
        }
    }
    if (target !== null) {
        return normal({ kind: "object", object: target.value });
    }
    const result = typedArraySpeciesCreate(
        array,
        [{ kind: "number", value: kept.length }],
        context,
        loc,
        "write",
    );
    if (result.type === "throw") {
        return result;
    }
    for (let index = 0; index < kept.length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const written = result.value.writeIndex(index, kept[index], context, loc);
        if (written.type === "throw") {
            return written;
        }
    }
    return normal({ kind: "object", object: result.value });
}

function reduce(
    reverse: boolean,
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
    const callback = args.length === 0 ? UNDEFINED : args[0];
    if (callback.kind !== "object" || callback.object.callable === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "typed array callback is not callable",
            loc,
        );
    }
    if (length === 0 && args.length < 2) {
        return languageFailure(
            context.realm,
            "TypeError",
            "empty typed array without initial value",
            loc,
        );
    }
    const direction = reverse ? -1 : 1;
    let index = reverse ? length - 1 : 0;
    let accumulator = args.length < 2 ? array.readIndex(index) : args[1];
    if (args.length < 2) {
        index += direction;
    }
    while (index >= 0 && index < length) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const called = context.call(
            callback,
            UNDEFINED,
            [accumulator, array.readIndex(index), { kind: "number", value: index }, receiver],
            loc,
        );
        if (called.type === "throw") {
            return called;
        }
        accumulator = called.value;
        index += direction;
    }
    return normal(accumulator);
}

export function registerTypedArrayCallbacks(realm: Realm): void {
    const proto = realm.binary.typedArrayPrototype;
    for (const name of [
        "every",
        "some",
        "find",
        "findIndex",
        "findLast",
        "findLastIndex",
        "forEach",
    ]) {
        realm.registerBuiltin(proto, name, 1, (receiver, args, context, loc) =>
            iterate(name, receiver, args, context, loc),
        );
    }
    for (const name of ["map", "filter"]) {
        realm.registerBuiltin(proto, name, 1, (receiver, args, context, loc) =>
            mapOrFilter(name === "filter", receiver, args, context, loc),
        );
    }
    for (const name of ["reduce", "reduceRight"]) {
        realm.registerBuiltin(proto, name, 1, (receiver, args, context, loc) =>
            reduce(name === "reduceRight", receiver, args, context, loc),
        );
    }
}
