import type { Realm } from "../realm.js";
import { GuestArrayBuffer, GuestBufferView } from "../binary-buffer.js";
import {
    elementKinds,
    elementSize,
    convertElement,
    readElement,
    writeElement,
    type ElementKind,
} from "../binary-elements.js";
import { getPrototypeFromConstructor } from "../constructor-prototype.js";
import { toIndex } from "../conversion.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    truthy,
    type GuestObject,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";
import { wellKnownToStringTag } from "../symbols.js";

export class GuestDataView extends GuestBufferView {}

// ECMA-262 25.3: https://tc39.es/ecma262/#sec-dataview-objects
function constructView(
    newTarget: GuestObject,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const value = args.length === 0 ? UNDEFINED : args[0];
    if (value.kind !== "object" || !(value.object instanceof GuestArrayBuffer)) {
        return languageFailure(context.realm, "TypeError", "DataView requires an ArrayBuffer", loc);
    }
    const buffer = value.object;
    const offset = toIndex(args.length < 2 ? UNDEFINED : args[1], context, loc);
    if (offset.type === "throw") {
        return offset;
    }
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    const bufferLength = buffer.byteLength;
    if (offset.value > bufferLength) {
        return languageFailure(context.realm, "RangeError", "DataView offset exceeds buffer", loc);
    }
    const lengthArgument = args.length < 3 ? UNDEFINED : args[2];
    let length: number | null = null;
    if (lengthArgument.kind !== "undefined") {
        const converted = toIndex(lengthArgument, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        length = converted.value;
        if (offset.value + length > bufferLength) {
            return languageFailure(context.realm, "RangeError", "DataView exceeds buffer", loc);
        }
    } else if (buffer.maxByteLength === null) {
        length = bufferLength - offset.value;
    }
    const proto = getPrototypeFromConstructor(newTarget, "DataView", context, loc);
    if (proto.type === "throw") {
        return proto;
    }
    // Length coercion and NewTarget.prototype may detach or shrink the buffer.
    if (buffer.detached) {
        return languageFailure(context.realm, "TypeError", "ArrayBuffer is detached", loc);
    }
    if (
        offset.value > buffer.byteLength ||
        (length !== null && offset.value + length > buffer.byteLength)
    ) {
        return languageFailure(context.realm, "RangeError", "DataView exceeds buffer", loc);
    }
    return normal({
        kind: "object",
        object: new GuestDataView(proto.value, buffer, offset.value, length),
    });
}

function viewAccessor(
    name: string,
    receiver: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestDataView)) {
        return languageFailure(context.realm, "TypeError", "receiver is not a DataView", loc);
    }
    const view = receiver.object;
    if (name === "buffer") {
        return normal({ kind: "object", object: view.buffer });
    }
    const length = view.viewByteLength();
    if (length < 0) {
        return normal({ kind: "number", value: 0 });
    }
    return normal({ kind: "number", value: name === "byteLength" ? length : view.byteOffset });
}

function accessView(
    kind: ElementKind,
    write: boolean,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestDataView)) {
        return languageFailure(context.realm, "TypeError", "receiver is not a DataView", loc);
    }
    const view = receiver.object;
    if (write && view.buffer.immutable) {
        return languageFailure(context.realm, "TypeError", "immutable ArrayBuffer", loc);
    }
    const index = toIndex(args.length === 0 ? UNDEFINED : args[0], context, loc);
    if (index.type === "throw") {
        return index;
    }
    // Value conversion precedes checking a view that it may detach or resize.
    const converted = write
        ? convertElement(kind, args.length < 2 ? UNDEFINED : args[1], context, loc)
        : null;
    if (converted !== null && converted.type === "throw") {
        return converted;
    }
    const endianIndex = write ? 2 : 1;
    const endian = args.length <= endianIndex ? UNDEFINED : args[endianIndex];
    const littleEndian = truthy(endian);
    const length = view.viewByteLength();
    if (length < 0) {
        return languageFailure(context.realm, "TypeError", "DataView is out of bounds", loc);
    }
    if (index.value + elementSize(kind) > length) {
        return languageFailure(context.realm, "RangeError", "DataView access exceeds view", loc);
    }
    const byteIndex = view.byteOffset + index.value;
    if (converted !== null) {
        writeElement(view.buffer.data, byteIndex, kind, converted.value, littleEndian);
        return normal();
    }
    return normal(readElement(view.buffer.data, byteIndex, kind, littleEndian));
}

export function registerDataView(realm: Realm): void {
    const proto = realm.binary.dataViewPrototype;
    const constructor = realm.createBuiltinConstructor(
        "DataView",
        1,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", "DataView requires new", loc),
        (_callee, newTarget, args, context, loc) => constructView(newTarget, args, context, loc),
    );
    constructor.bootstrapDefine("prototype", { value: { kind: "object", object: proto } });
    proto.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    proto.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "DataView" },
        configurable: true,
    });
    for (const name of ["buffer", "byteLength", "byteOffset"]) {
        const getter = realm.createBuiltin("get " + name, 0, (receiver, _args, context, loc) =>
            viewAccessor(name, receiver, context, loc),
        );
        proto.bootstrapDefine(name, {
            get: { kind: "object", object: getter },
            configurable: true,
        });
    }
    for (const kind of elementKinds) {
        if (kind === "Uint8Clamped") {
            continue;
        }
        realm.registerBuiltin(proto, "get" + kind, 1, (receiver, args, context, loc) =>
            accessView(kind, false, receiver, args, context, loc),
        );
        realm.registerBuiltin(proto, "set" + kind, 2, (receiver, args, context, loc) =>
            accessView(kind, true, receiver, args, context, loc),
        );
    }
    realm.defineScriptGlobal("DataView", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
}
