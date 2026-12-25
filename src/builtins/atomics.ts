import type { Realm } from "../realm.js";
import type { GuestTypedArray } from "../typed-array-object.js";
import { typedInteger, validateTypedArray } from "../typed-array-operations.js";
import {
    convertElement,
    elementSize,
    isBigIntElement,
    readElement,
    writeElement,
    type ElementKind,
} from "../binary-elements.js";
import type { NumericCompletion, NumericValue } from "../numeric.js";
import { toIndex, toNumber } from "../conversion.js";
import { toPrimitive } from "../primitive-conversion.js";
import { wellKnownToStringTag } from "../symbols.js";
import { intrinsicPromiseCapability } from "../promise.js";
import { AtomicWaiters } from "../atomic-waiters.js";
import {
    languageFailure,
    normal,
    sameValue,
    UNDEFINED,
    unsupportedFailure,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

// ECMA-262 25.4: https://tc39.es/ecma262/#sec-atomics-object
// Rift has one non-blocking agent. After guest argument conversions the read
// and write run together, without any guest calls or jobs in between.
function integerOperand(
    kind: ElementKind,
    value: Value,
    context: OperationContext,
    loc: Location,
): NumericCompletion {
    if (isBigIntElement(kind)) {
        return convertElement(kind, value, context, loc);
    }
    const integer = typedInteger(value, context, loc);
    return integer.type === "throw"
        ? integer
        : { type: "normal", value: { kind: "number", value: integer.value } };
}

function narrowOperand(kind: ElementKind, value: NumericValue): NumericValue {
    // Compare and combine the encoded values. Adding a huge Number directly
    // could lose the low bits of the stored integer before truncation.
    const data = new DataView(new ArrayBuffer(8));
    writeElement(data, 0, kind, value, true);
    return readElement(data, 0, kind, true);
}

function combine(name: string, old: NumericValue, operand: NumericValue): NumericValue {
    if (old.kind === "number" && operand.kind === "number") {
        switch (name) {
            case "add":
                return { kind: "number", value: old.value + operand.value };
            case "sub":
                return { kind: "number", value: old.value - operand.value };
            case "and":
                return { kind: "number", value: old.value & operand.value };
            case "or":
                return { kind: "number", value: old.value | operand.value };
            case "xor":
                return { kind: "number", value: old.value ^ operand.value };
        }
    }
    if (old.kind === "bigint" && operand.kind === "bigint") {
        switch (name) {
            case "add":
                return { kind: "bigint", value: old.value + operand.value };
            case "sub":
                return { kind: "bigint", value: old.value - operand.value };
            case "and":
                return { kind: "bigint", value: old.value & operand.value };
            case "or":
                return { kind: "bigint", value: old.value | operand.value };
            case "xor":
                return { kind: "bigint", value: old.value ^ operand.value };
        }
    }
    throw new Error("invalid atomic operation");
}

function memoryOperation(
    name: string,
    array: GuestTypedArray,
    byteIndex: number,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const kind = array.elementKind;
    const operand =
        name === "load"
            ? null
            : integerOperand(kind, args.length < 3 ? UNDEFINED : args[2], context, loc);
    if (operand !== null && operand.type === "throw") {
        return operand;
    }
    const replacement =
        name === "compareExchange"
            ? integerOperand(kind, args.length < 4 ? UNDEFINED : args[3], context, loc)
            : null;
    if (replacement !== null && replacement.type === "throw") {
        return replacement;
    }

    // Coercions can detach or resize the backing buffer. A tracking view
    // may still be in bounds even though its selected element disappeared.
    if (array.viewByteLength() < 0) {
        return languageFailure(context.realm, "TypeError", "typed array is out of bounds", loc);
    }
    if (byteIndex + elementSize(kind) > array.buffer.byteLength) {
        return languageFailure(context.realm, "RangeError", "atomic index out of range", loc);
    }
    const data = array.buffer.data;
    if (operand === null) {
        return normal(readElement(data, byteIndex, kind, true));
    }
    if (name === "store") {
        writeElement(data, byteIndex, kind, operand.value, true);
        return normal(operand.value);
    }
    const old = readElement(data, byteIndex, kind, true);
    if (name === "exchange") {
        writeElement(data, byteIndex, kind, operand.value, true);
    } else if (replacement !== null) {
        if (sameValue(old, narrowOperand(kind, operand.value))) {
            writeElement(data, byteIndex, kind, replacement.value, true);
        }
    } else {
        const updated = combine(name, old, narrowOperand(kind, operand.value));
        writeElement(data, byteIndex, kind, updated, true);
    }
    return normal(old);
}

function notify(
    array: GuestTypedArray,
    byteIndex: number,
    count: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    let limit = Infinity;
    if (count.kind !== "undefined") {
        const integer = typedInteger(count, context, loc);
        if (integer.type === "throw") {
            return integer;
        }
        limit = Math.max(integer.value, 0);
    }
    // Even ordinary buffers require count coercion. There is no second
    // bounds check here; notification never reads the selected element.
    const waiters = array.buffer.waiters;
    let notified = 0;
    while (waiters !== null && notified < limit) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const resolve = waiters.take(byteIndex);
        if (resolve === null) {
            break;
        }
        const resolved = context.call(resolve, UNDEFINED, [{ kind: "string", value: "ok" }], loc);
        if (resolved.type === "throw") {
            return resolved;
        }
        notified++;
    }
    return normal({ kind: "number", value: notified });
}

function waitResult(realm: Realm, async: boolean, value: Value): ValueCompletion {
    const result = realm.createObject();
    result.bootstrapDefine("async", {
        value: { kind: "boolean", value: async },
        writable: true,
        enumerable: true,
        configurable: true,
    });
    result.bootstrapDefine("value", {
        value,
        writable: true,
        enumerable: true,
        configurable: true,
    });
    return normal({ kind: "object", object: result });
}

function wait(
    async: boolean,
    array: GuestTypedArray,
    byteIndex: number,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const kind = array.elementKind;
    const expected = integerOperand(kind, args.length < 3 ? UNDEFINED : args[2], context, loc);
    if (expected.type === "throw") {
        return expected;
    }
    const primitive = toPrimitive(args.length < 4 ? UNDEFINED : args[3], "number", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const timeout = toNumber(primitive.value, loc, context.realm);
    if (timeout.type === "throw") {
        return timeout;
    }
    if (!async) {
        return languageFailure(context.realm, "TypeError", "this agent cannot block", loc);
    }
    const buffer = array.buffer;
    const witness = readElement(buffer.data, byteIndex, kind, true);
    if (!sameValue(witness, narrowOperand(kind, expected.value))) {
        return waitResult(context.realm, false, { kind: "string", value: "not-equal" });
    }
    if (timeout.value <= 0) {
        return waitResult(context.realm, false, { kind: "string", value: "timed-out" });
    }
    if (Number.isFinite(timeout.value)) {
        return unsupportedFailure(
            "runtime.atomics-timeout",
            "TypeError",
            "finite Atomics.waitAsync waits require a host timer",
            loc,
        );
    }
    // Infinity and NaN (including omitted timeout) wait until notification.
    const capability = intrinsicPromiseCapability(context.realm);
    if (buffer.waiters === null) {
        buffer.waiters = new AtomicWaiters();
    }
    buffer.waiters.add(byteIndex, capability.resolve);
    return waitResult(context.realm, true, capability.promise);
}

function atomicAccess(
    name: string,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const waiting = name === "wait" || name === "waitAsync";
    const waitable = waiting || name === "notify";
    const checked = validateTypedArray(
        args.length === 0 ? UNDEFINED : args[0],
        context,
        loc,
        waitable || name === "load" ? "read" : "write",
    );
    if (checked.type === "throw") {
        return checked;
    }
    const array = checked.value;
    const kind = array.elementKind;
    if (waitable && kind !== "Int32" && kind !== "BigInt64") {
        return languageFailure(
            context.realm,
            "TypeError",
            "expected Int32Array or BigInt64Array",
            loc,
        );
    }
    if (kind === "Uint8Clamped" || kind === "Float16" || kind === "Float32" || kind === "Float64") {
        return languageFailure(context.realm, "TypeError", "expected an integer typed array", loc);
    }
    if (waiting && !array.buffer.shared) {
        return languageFailure(context.realm, "TypeError", "waiting requires a shared buffer", loc);
    }
    const length = array.elementLength;
    const index = toIndex(args.length < 2 ? UNDEFINED : args[1], context, loc);
    if (index.type === "throw") {
        return index;
    }
    if (index.value >= length) {
        return languageFailure(context.realm, "RangeError", "atomic index out of range", loc);
    }
    const byteIndex = array.byteOffset + index.value * elementSize(kind);
    if (waiting) {
        return wait(name === "waitAsync", array, byteIndex, args, context, loc);
    }
    if (name === "notify") {
        return notify(array, byteIndex, args.length < 3 ? UNDEFINED : args[2], context, loc);
    }
    return memoryOperation(name, array, byteIndex, args, context, loc);
}

export function registerAtomics(realm: Realm): void {
    const object = realm.createObject();
    object.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "Atomics" },
        configurable: true,
    });
    for (const [name, length] of [
        ["add", 3],
        ["and", 3],
        ["compareExchange", 4],
        ["exchange", 3],
        ["load", 2],
        ["notify", 3],
        ["or", 3],
        ["store", 3],
        ["sub", 3],
        ["wait", 4],
        ["waitAsync", 4],
        ["xor", 3],
    ] as const) {
        realm.registerBuiltin(object, name, length, (_receiver, args, context, loc) =>
            atomicAccess(name, args, context, loc),
        );
    }
    realm.registerBuiltin(object, "isLockFree", 1, (_receiver, args, context, loc) => {
        const size = typedInteger(args.length === 0 ? UNDEFINED : args[0], context, loc);
        if (size.type === "throw") {
            return size;
        }
        // All supported widths use the same lock-free single-agent path.
        const width = size.value;
        return normal({
            kind: "boolean",
            value: width === 1 || width === 2 || width === 4 || width === 8,
        });
    });
    realm.registerBuiltin(object, "pause", 0, (_receiver, _args, _context, _loc) => normal());
    realm.defineScriptGlobal("Atomics", {
        value: { kind: "object", object },
        writable: true,
        configurable: true,
    });
}
