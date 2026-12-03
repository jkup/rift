import type { Realm } from "../realm.js";
import { getPrototypeFromConstructor } from "../constructor-prototype.js";
import { toIndex } from "../conversion.js";
import { toClampedIndex } from "../array-like.js";
import {
    GuestArrayBuffer,
    GuestBufferView,
    allocateBuffer,
    chargeBufferBytes,
    copyBufferBytes,
} from "../binary-buffer.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type GuestObject,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";
import { wellKnownSpecies, wellKnownToStringTag } from "../symbols.js";

// ECMA-262 25.1: https://tc39.es/ecma262/#sec-arraybuffer-objects
function constructBuffer(
    newTarget: GuestObject,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const length = toIndex(args.length === 0 ? UNDEFINED : args[0], context, loc);
    if (length.type === "throw") {
        return length;
    }
    let maximum: number | null = null;
    const options = args.length < 2 ? UNDEFINED : args[1];
    if (options.kind === "object") {
        const value = options.object.internalGet("maxByteLength", options, context, loc);
        if (value.type === "throw") {
            return value;
        }
        if (value.value.kind !== "undefined") {
            const index = toIndex(value.value, context, loc);
            if (index.type === "throw") {
                return index;
            }
            maximum = index.value;
        }
    }
    // This comparison precedes NewTarget.prototype access.
    if (maximum !== null && length.value > maximum) {
        return languageFailure(context.realm, "RangeError", "byte length exceeds maximum", loc);
    }
    const proto = getPrototypeFromConstructor(newTarget, "ArrayBuffer", context, loc);
    if (proto.type === "throw") {
        return proto;
    }
    const buffer = allocateBuffer(proto.value, length.value, maximum, context, loc);
    return buffer.type === "throw" ? buffer : normal({ kind: "object", object: buffer.value });
}

function transferBuffer(
    buffer: GuestArrayBuffer,
    length: Value,
    preserveResizability: boolean,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    let newLength = buffer.byteLength;
    if (length.kind !== "undefined") {
        const converted = toIndex(length, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        newLength = converted.value;
    }
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    const created = allocateBuffer(
        context.realm.binary.arrayBufferPrototype,
        newLength,
        preserveResizability ? buffer.maxByteLength : null,
        context,
        loc,
    );
    if (created.type === "throw") {
        return created;
    }
    copyBufferBytes(created.value, 0, buffer, 0, Math.min(newLength, buffer.byteLength));
    buffer.detach();
    return normal({ kind: "object", object: created.value });
}

function bufferSpecies(
    buffer: GuestArrayBuffer,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const intrinsic = context.realm.binary.arrayBufferConstructor;
    if (intrinsic === null) {
        throw new Error("missing ArrayBuffer intrinsic");
    }
    const constructor = buffer.internalGet(
        "constructor",
        { kind: "object", object: buffer },
        context,
        loc,
    );
    if (constructor.type === "throw") {
        return constructor;
    }
    if (constructor.value.kind === "undefined") {
        return normal({ kind: "object", object: intrinsic });
    }
    if (constructor.value.kind !== "object") {
        return languageFailure(context.realm, "TypeError", "invalid buffer constructor", loc);
    }
    const species = constructor.value.object.internalGet(
        wellKnownSpecies,
        constructor.value,
        context,
        loc,
    );
    if (species.type === "throw") {
        return species;
    }
    if (species.value.kind === "undefined" || species.value.kind === "null") {
        return normal({ kind: "object", object: intrinsic });
    }
    if (species.value.kind !== "object" || species.value.object.constructorSlot === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "buffer species is not a constructor",
            loc,
        );
    }
    return species;
}

function sliceBuffer(
    buffer: GuestArrayBuffer,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    const length = buffer.byteLength;
    const start = toClampedIndex(args.length === 0 ? UNDEFINED : args[0], length, context, loc);
    if (start.type === "throw") {
        return start;
    }
    let end = length;
    if (args.length > 1 && args[1].kind !== "undefined") {
        const converted = toClampedIndex(args[1], length, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        end = converted.value;
    }
    const count = Math.max(end - start.value, 0);
    const species = bufferSpecies(buffer, context, loc);
    if (species.type === "throw") {
        return species;
    }
    const construct = context.construct;
    if (construct === undefined) {
        throw new Error("buffer construction unavailable");
    }
    const created = construct(
        species.value,
        [{ kind: "number", value: count }],
        species.value,
        loc,
    );
    if (created.type === "throw") {
        return created;
    }
    const target = created.value;
    if (target.kind !== "object" || !(target.object instanceof GuestArrayBuffer)) {
        return languageFailure(
            context.realm,
            "TypeError",
            "species did not create an ArrayBuffer",
            loc,
        );
    }
    if (
        target.object.detached ||
        target.object === buffer ||
        target.object.byteLength < count ||
        buffer.detached
    ) {
        return languageFailure(context.realm, "TypeError", "invalid ArrayBuffer slice", loc);
    }
    const copyLength = Math.min(count, Math.max(buffer.byteLength - start.value, 0));
    const charged = chargeBufferBytes(copyLength, context, loc);
    if (charged.type === "throw") {
        return charged;
    }
    copyBufferBytes(target.object, 0, buffer, start.value, copyLength);
    return created;
}

function bufferMethod(
    name: string,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestArrayBuffer)) {
        return languageFailure(context.realm, "TypeError", "receiver is not an ArrayBuffer", loc);
    }
    const buffer = receiver.object;
    const value = args.length === 0 ? UNDEFINED : args[0];
    switch (name) {
        case "byteLength":
            return normal({ kind: "number", value: buffer.byteLength });
        case "maxByteLength":
            return normal({
                kind: "number",
                value: buffer.detached ? 0 : (buffer.maxByteLength ?? buffer.byteLength),
            });
        case "resizable":
            return normal({ kind: "boolean", value: buffer.maxByteLength !== null });
        case "detached":
            return normal({ kind: "boolean", value: buffer.detached });
        case "slice":
            return sliceBuffer(buffer, args, context, loc);
        case "transfer":
            return transferBuffer(buffer, value, true, context, loc);
        case "transferToFixedLength":
            return transferBuffer(buffer, value, false, context, loc);
    }
    if (buffer.maxByteLength === null) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is not resizable", loc);
    }
    const length = toIndex(value, context, loc);
    if (length.type === "throw") {
        return length;
    }
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    if (length.value > buffer.maxByteLength) {
        return languageFailure(context.realm, "RangeError", "byte length exceeds maximum", loc);
    }
    const charged = chargeBufferBytes(length.value, context, loc);
    if (charged.type === "throw") {
        return charged;
    }
    buffer.resizeStorage(length.value);
    return normal();
}

export function registerArrayBuffer(realm: Realm): GuestObject {
    const constructor = realm.createBuiltinConstructor(
        "ArrayBuffer",
        1,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", "ArrayBuffer requires new", loc),
        (_callee, newTarget, args, context, loc) => constructBuffer(newTarget, args, context, loc),
    );
    constructor.bootstrapDefine("prototype", {
        value: { kind: "object", object: realm.binary.arrayBufferPrototype },
    });
    realm.binary.arrayBufferPrototype.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    realm.binary.arrayBufferPrototype.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "ArrayBuffer" },
        configurable: true,
    });
    const species = realm.createBuiltin(
        "get [Symbol.species]",
        0,
        (receiver, _args, _context, _loc) => normal(receiver),
    );
    constructor.bootstrapDefine(wellKnownSpecies, {
        get: { kind: "object", object: species },
        configurable: true,
    });
    realm.registerBuiltin(constructor, "isView", 1, (_receiver, args, _context, _loc) => {
        const value = args.length === 0 ? UNDEFINED : args[0];
        return normal({
            kind: "boolean",
            value: value.kind === "object" && value.object instanceof GuestBufferView,
        });
    });
    for (const name of ["byteLength", "maxByteLength", "resizable", "detached"]) {
        const getter = realm.createBuiltin("get " + name, 0, (receiver, args, context, loc) =>
            bufferMethod(name, receiver, args, context, loc),
        );
        realm.binary.arrayBufferPrototype.bootstrapDefine(name, {
            get: { kind: "object", object: getter },
            configurable: true,
        });
    }
    for (const [name, length] of [
        ["slice", 2],
        ["resize", 1],
        ["transfer", 0],
        ["transferToFixedLength", 0],
    ] as const) {
        realm.registerBuiltin(
            realm.binary.arrayBufferPrototype,
            name,
            length,
            (receiver, args, context, loc) => bufferMethod(name, receiver, args, context, loc),
        );
    }
    realm.defineScriptGlobal("ArrayBuffer", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    return constructor;
}
