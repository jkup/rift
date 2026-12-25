import { GuestTypedArray } from "./typed-array-object.js";
import type { TypedArrayCompletion } from "./typed-array-create.js";
import { isBigIntElement } from "./binary-elements.js";
import { wellKnownSpecies } from "./symbols.js";
import { languageFailure, type GuestObject, type Value, type OperationContext } from "./runtime.js";
import { toIntegerOrInfinity, type NumberCompletion } from "./conversion.js";
import { toPrimitive } from "./primitive-conversion.js";
import type { Location } from "./syntax.js";

type AccessMode = "read" | "write";

export function validateTypedArray(
    value: Value,
    context: OperationContext,
    loc: Location,
    mode: AccessMode = "read",
): TypedArrayCompletion {
    if (value.kind !== "object" || !(value.object instanceof GuestTypedArray)) {
        return languageFailure(context.realm, "TypeError", "receiver is not a typed array", loc);
    }
    if (mode === "write" && value.object.buffer.immutable) {
        return languageFailure(context.realm, "TypeError", "immutable ArrayBuffer", loc);
    }
    if (value.object.viewByteLength() < 0) {
        return languageFailure(context.realm, "TypeError", "typed array is out of bounds", loc);
    }
    return { type: "normal", value: value.object };
}

export function createTypedArrayFromConstructor(
    constructor: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
    mode: AccessMode,
): TypedArrayCompletion {
    if (constructor.kind !== "object" || constructor.object.constructorSlot === null) {
        return languageFailure(context.realm, "TypeError", "typed array constructor required", loc);
    }
    if (context.construct === undefined) {
        throw new Error("typed array construction unavailable");
    }
    const created = context.construct(constructor, args, constructor, loc);
    if (created.type === "throw") {
        return created;
    }
    const array = validateTypedArray(created.value, context, loc, mode);
    if (array.type === "throw") {
        return array;
    }
    if (
        args.length === 1 &&
        args[0].kind === "number" &&
        array.value.elementLength < args[0].value
    ) {
        return languageFailure(
            context.realm,
            "TypeError",
            "constructed typed array is too short",
            loc,
        );
    }
    return array;
}

function intrinsicConstructor(array: GuestTypedArray, context: OperationContext): GuestObject {
    const constructor = context.realm.binary.typedArrayConstructors.get(array.elementKind);
    if (constructor === undefined) {
        throw new Error("missing typed array intrinsic");
    }
    return constructor;
}

export function createSameTypedArray(
    array: GuestTypedArray,
    length: number,
    context: OperationContext,
    loc: Location,
): TypedArrayCompletion {
    return createTypedArrayFromConstructor(
        { kind: "object", object: intrinsicConstructor(array, context) },
        [{ kind: "number", value: length }],
        context,
        loc,
        "write",
    );
}

export function typedArraySpeciesCreate(
    array: GuestTypedArray,
    args: Value[],
    context: OperationContext,
    loc: Location,
    mode: AccessMode,
): TypedArrayCompletion {
    let selected: Value = { kind: "object", object: intrinsicConstructor(array, context) };
    const constructor = array.internalGet(
        "constructor",
        { kind: "object", object: array },
        context,
        loc,
    );
    if (constructor.type === "throw") {
        return constructor;
    }
    if (constructor.value.kind !== "undefined") {
        if (constructor.value.kind !== "object") {
            return languageFailure(
                context.realm,
                "TypeError",
                "typed array constructor is not an object",
                loc,
            );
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
        if (species.value.kind !== "null" && species.value.kind !== "undefined") {
            selected = species.value;
        }
    }
    const created = createTypedArrayFromConstructor(selected, args, context, loc, mode);
    if (created.type === "throw") {
        return created;
    }
    if (isBigIntElement(array.elementKind) !== isBigIntElement(created.value.elementKind)) {
        return languageFailure(context.realm, "TypeError", "typed array content types differ", loc);
    }
    return created;
}

export function typedInteger(
    value: Value,
    context: OperationContext,
    loc: Location,
): NumberCompletion {
    const primitive = toPrimitive(value, "number", context, loc);
    return primitive.type === "throw"
        ? primitive
        : toIntegerOrInfinity(primitive.value, loc, context.realm);
}
