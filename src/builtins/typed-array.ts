import type { Realm } from "../realm.js";
import { GuestTypedArray } from "../typed-array-object.js";
import { elementKinds, elementSize, type ElementKind } from "../binary-elements.js";
import { constructTypedArray } from "../typed-array-create.js";
import { registerTypedArrayFactories } from "./typed-array-factory.js";
import { registerTypedArrayReads } from "./typed-array-read.js";
import { registerTypedArrayCallbacks } from "./typed-array-callback.js";
import { registerTypedArrayMutators } from "./typed-array-mutation.js";
import { registerTypedArrayCopies } from "./typed-array-copy.js";
import { registerTypedArraySort } from "./typed-array-sort.js";
import { registerUint8ArrayText } from "./uint8array-text.js";
import { wellKnownSpecies, wellKnownToStringTag } from "../symbols.js";
import {
    languageFailure,
    normal,
    type GuestObject,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function typedAccessor(
    name: string,
    receiver: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestTypedArray)) {
        if (name === "tag") {
            return normal();
        }
        return languageFailure(context.realm, "TypeError", "receiver is not a typed array", loc);
    }
    const array = receiver.object;
    switch (name) {
        case "buffer":
            return normal({ kind: "object", object: array.buffer });
        case "tag":
            return normal({ kind: "string", value: array.elementKind + "Array" });
        case "byteOffset":
            return normal({
                kind: "number",
                value: array.viewByteLength() < 0 ? 0 : array.byteOffset,
            });
        case "byteLength":
            return normal({
                kind: "number",
                value: array.elementLength * elementSize(array.elementKind),
            });
        default:
            return normal({ kind: "number", value: array.elementLength });
    }
}

function registerConstructor(realm: Realm, base: GuestObject, kind: ElementKind): void {
    const name = kind + "Array";
    const constructor = realm.createBuiltinConstructor(
        name,
        3,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", name + " requires new", loc),
        (_callee, newTarget, args, context, loc) =>
            constructTypedArray(kind, newTarget, args, context, loc),
    );
    constructor.setPrototypeOf(base);
    const proto = realm.binary.typedArrayPrototypes.get(kind);
    if (proto === undefined) {
        throw new Error("missing typed array prototype");
    }
    constructor.bootstrapDefine("prototype", { value: { kind: "object", object: proto } });
    constructor.bootstrapDefine("BYTES_PER_ELEMENT", {
        value: { kind: "number", value: elementSize(kind) },
    });
    proto.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    proto.bootstrapDefine("BYTES_PER_ELEMENT", {
        value: { kind: "number", value: elementSize(kind) },
    });
    realm.binary.typedArrayConstructors.set(kind, constructor);
    realm.defineScriptGlobal(name, {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
}

export function registerTypedArrays(realm: Realm): void {
    const base = realm.createBuiltinConstructor(
        "TypedArray",
        0,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", "TypedArray is abstract", loc),
        (_callee, _newTarget, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", "TypedArray is abstract", loc),
    );
    const proto = realm.binary.typedArrayPrototype;
    base.bootstrapDefine("prototype", { value: { kind: "object", object: proto } });
    proto.bootstrapDefine("constructor", {
        value: { kind: "object", object: base },
        writable: true,
        configurable: true,
    });
    const species = realm.createBuiltin(
        "get [Symbol.species]",
        0,
        (receiver, _args, _context, _loc) => normal(receiver),
    );
    base.bootstrapDefine(wellKnownSpecies, {
        get: { kind: "object", object: species },
        configurable: true,
    });
    registerTypedArrayFactories(realm, base);
    registerTypedArrayReads(realm);
    registerTypedArrayCallbacks(realm);
    registerTypedArrayMutators(realm);
    registerTypedArrayCopies(realm);
    registerTypedArraySort(realm);
    for (const name of ["buffer", "byteLength", "byteOffset", "length", "tag"]) {
        const key = name === "tag" ? wellKnownToStringTag : name;
        const getterName = name === "tag" ? "get [Symbol.toStringTag]" : "get " + name;
        const getter = realm.createBuiltin(getterName, 0, (receiver, _args, context, loc) =>
            typedAccessor(name, receiver, context, loc),
        );
        proto.bootstrapDefine(key, { get: { kind: "object", object: getter }, configurable: true });
    }
    for (const kind of elementKinds) {
        registerConstructor(realm, base, kind);
    }
    registerUint8ArrayText(realm);
}
