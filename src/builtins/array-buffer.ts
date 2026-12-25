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

// ECMA-262 25.1 and 25.2 share construction and slice logic, with distinct
// brands, default prototypes and species constructors for the two kinds.
type BufferKind = "ArrayBuffer" | "SharedArrayBuffer";

function constructBuffer(
    kind: BufferKind,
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
    const proto = getPrototypeFromConstructor(newTarget, kind, context, loc);
    if (proto.type === "throw") {
        return proto;
    }
    const buffer = allocateBuffer(
        proto.value,
        length.value,
        maximum,
        context,
        loc,
        kind === "SharedArrayBuffer" ? "shared" : "ordinary",
    );
    return buffer.type === "throw" ? buffer : normal({ kind: "object", object: buffer.value });
}

function transferBuffer(
    buffer: GuestArrayBuffer,
    length: Value,
    mode: "transfer" | "transferToFixedLength" | "transferToImmutable",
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
    // ToIndex can run guest code, even on an already non-detachable receiver.
    if (buffer.detached || buffer.immutable) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer cannot be detached", loc);
    }
    const created = allocateBuffer(
        context.realm.binary.arrayBufferPrototype,
        newLength,
        mode === "transfer" ? buffer.maxByteLength : null,
        context,
        loc,
        mode === "transferToImmutable" ? "immutable" : "ordinary",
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
    const intrinsic = buffer.shared
        ? context.realm.binary.sharedArrayBufferConstructor
        : context.realm.binary.arrayBufferConstructor;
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

// https://tc39.es/proposal-immutable-arraybuffer/#sec-arraybuffer.prototype.slicetoimmutable
function immutableSlice(
    buffer: GuestArrayBuffer,
    start: number,
    end: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    // Recheck after both conversions, using the end resolved against the
    // original length. Even an empty range must still fit. No species lookup.
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    if (end > buffer.byteLength) {
        return languageFailure(context.realm, "RangeError", "slice exceeds resized buffer", loc);
    }
    const count = Math.max(end - start, 0);
    const created = allocateBuffer(
        context.realm.binary.arrayBufferPrototype,
        count,
        null,
        context,
        loc,
        "immutable",
    );
    if (created.type === "throw") {
        return created;
    }
    copyBufferBytes(created.value, 0, buffer, start, count);
    return normal({ kind: "object", object: created.value });
}

function sliceBuffer(
    buffer: GuestArrayBuffer,
    args: Value[],
    immutable: boolean,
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
    if (immutable) {
        return immutableSlice(buffer, start.value, end, context, loc);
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
        target.object.shared !== buffer.shared ||
        target.object.detached ||
        target.object.immutable ||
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
    kind: BufferKind,
    name: string,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (
        receiver.kind !== "object" ||
        !(receiver.object instanceof GuestArrayBuffer) ||
        receiver.object.shared !== (kind === "SharedArrayBuffer")
    ) {
        return languageFailure(
            context.realm,
            "TypeError",
            "incompatible " + kind + " receiver",
            loc,
        );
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
        case "growable":
        case "resizable":
            return normal({ kind: "boolean", value: buffer.maxByteLength !== null });
        case "detached":
            return normal({ kind: "boolean", value: buffer.detached });
        case "immutable":
            return normal({ kind: "boolean", value: buffer.immutable });
        case "slice":
        case "sliceToImmutable":
            return sliceBuffer(buffer, args, name === "sliceToImmutable", context, loc);
        case "transfer":
        case "transferToFixedLength":
        case "transferToImmutable":
            return transferBuffer(buffer, value, name, context, loc);
        case "resize":
        case "grow":
            return resizeBuffer(buffer, value, context, loc);
        default:
            throw new Error("unknown buffer method");
    }
}

function resizeBuffer(
    buffer: GuestArrayBuffer,
    value: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (buffer.maxByteLength === null) {
        return languageFailure(context.realm, "TypeError", "buffer has fixed length", loc);
    }
    const length = toIndex(value, context, loc);
    if (length.type === "throw") {
        return length;
    }
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    // Length coercion may already have grown the shared buffer.
    if (buffer.shared && length.value < buffer.byteLength) {
        return languageFailure(context.realm, "RangeError", "SharedArrayBuffer cannot shrink", loc);
    }
    if (length.value === buffer.byteLength) {
        return normal();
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

export function registerArrayBuffer(realm: Realm, kind: BufferKind): GuestObject {
    const shared = kind === "SharedArrayBuffer";
    const proto = shared
        ? realm.binary.sharedArrayBufferPrototype
        : realm.binary.arrayBufferPrototype;
    const constructor = realm.createBuiltinConstructor(
        kind,
        1,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", kind + " requires new", loc),
        (_callee, newTarget, args, context, loc) =>
            constructBuffer(kind, newTarget, args, context, loc),
    );
    constructor.bootstrapDefine("prototype", { value: { kind: "object", object: proto } });
    proto.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    proto.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: kind },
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
    if (!shared) {
        realm.registerBuiltin(constructor, "isView", 1, (_receiver, args, _context, _loc) => {
            const value = args.length === 0 ? UNDEFINED : args[0];
            return normal({
                kind: "boolean",
                value: value.kind === "object" && value.object instanceof GuestBufferView,
            });
        });
    }
    const getters = shared
        ? ["byteLength", "growable", "maxByteLength"]
        : ["byteLength", "maxByteLength", "resizable", "detached", "immutable"];
    for (const name of getters) {
        const getter = realm.createBuiltin("get " + name, 0, (receiver, args, context, loc) =>
            bufferMethod(kind, name, receiver, args, context, loc),
        );
        proto.bootstrapDefine(name, {
            get: { kind: "object", object: getter },
            configurable: true,
        });
    }
    const methods: [string, number][] = shared
        ? [
              ["grow", 1],
              ["slice", 2],
          ]
        : [
              ["slice", 2],
              ["sliceToImmutable", 2],
              ["resize", 1],
              ["transfer", 0],
              ["transferToFixedLength", 0],
              ["transferToImmutable", 0],
          ];
    for (const [name, length] of methods) {
        realm.registerBuiltin(proto, name, length, (receiver, args, context, loc) =>
            bufferMethod(kind, name, receiver, args, context, loc),
        );
    }
    realm.defineScriptGlobal(kind, {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    return constructor;
}
