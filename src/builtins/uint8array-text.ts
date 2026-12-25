import type { Realm } from "../realm.js";
import { GuestTypedArray } from "../typed-array-object.js";
import { allocateTypedArray, type TypedArrayCompletion } from "../typed-array-create.js";
import { validateTypedArray } from "../typed-array-operations.js";
import {
    BASE64,
    BASE64URL,
    decodeBase64,
    decodeHex,
    type ChunkHandling,
    type DecodedBytes,
} from "../binary-text.js";
import {
    GuestObject,
    normal,
    languageFailure,
    truthy,
    UNDEFINED,
    type Value,
    type ValueCompletion,
    type OperationContext,
    type ThrowCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

type TextOptions = { alphabet: string; handling: ChunkHandling; omitPadding: boolean };
type OptionsCompletion = { type: "normal"; value: TextOptions } | ThrowCompletion;

function stringOption(
    options: Value,
    name: string,
    fallback: string,
    allowed: string[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (options.kind === "undefined") {
        return normal({ kind: "string", value: fallback });
    }
    if (options.kind !== "object") {
        return languageFailure(context.realm, "TypeError", "options must be an object", loc);
    }
    const read = options.object.internalGet(name, options, context, loc);
    if (read.type === "throw") {
        return read;
    }
    if (read.value.kind === "undefined") {
        return normal({ kind: "string", value: fallback });
    }
    if (read.value.kind !== "string" || !allowed.includes(read.value.value)) {
        return languageFailure(context.realm, "TypeError", "invalid " + name, loc);
    }
    return read;
}

function textOptions(
    options: Value,
    encode: boolean,
    context: OperationContext,
    loc: Location,
): OptionsCompletion {
    const alphabet = stringOption(
        options,
        "alphabet",
        "base64",
        ["base64", "base64url"],
        context,
        loc,
    );
    if (alphabet.type === "throw") {
        return alphabet;
    }
    const result: TextOptions = {
        alphabet:
            alphabet.value.kind === "string" && alphabet.value.value === "base64url"
                ? BASE64URL
                : BASE64,
        handling: "loose",
        omitPadding: false,
    };
    if (encode) {
        if (options.kind === "object") {
            const read = options.object.internalGet("omitPadding", options, context, loc);
            if (read.type === "throw") {
                return read;
            }
            result.omitPadding = truthy(read.value);
        }
    } else {
        const handling = stringOption(
            options,
            "lastChunkHandling",
            "loose",
            ["loose", "strict", "stop-before-partial"],
            context,
            loc,
        );
        if (handling.type === "throw") {
            return handling;
        }
        if (handling.value.kind === "string" && handling.value.value === "strict") {
            result.handling = "strict";
        }
        if (handling.value.kind === "string" && handling.value.value === "stop-before-partial") {
            result.handling = "stop-before-partial";
        }
    }
    return { type: "normal", value: result };
}

function uint8Brand(
    receiver: Value,
    context: OperationContext,
    loc: Location,
): TypedArrayCompletion {
    if (
        receiver.kind !== "object" ||
        !(receiver.object instanceof GuestTypedArray) ||
        receiver.object.elementKind !== "Uint8"
    ) {
        return languageFailure(context.realm, "TypeError", "receiver is not a Uint8Array", loc);
    }
    return { type: "normal", value: receiver.object };
}

function finishDecode(
    decoded: DecodedBytes,
    target: GuestTypedArray | null,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    // Syntax errors retain complete preceding bytes in setters. Factories must
    // reject before allocating their result. Decoding has already charged work.
    if (target !== null) {
        for (let index = 0; index < decoded.bytes.length; index++) {
            target.buffer.bytes[target.byteOffset + index] = decoded.bytes[index];
        }
    }
    if (decoded.invalid) {
        return languageFailure(context.realm, "SyntaxError", "invalid binary encoding", loc);
    }
    if (target === null) {
        const proto = context.realm.binary.typedArrayPrototypes.get("Uint8");
        if (proto === undefined) {
            throw new Error("missing Uint8Array intrinsic");
        }
        const created = allocateTypedArray(proto, "Uint8", decoded.bytes.length, context, loc);
        if (created.type === "throw") {
            return created;
        }
        for (let index = 0; index < decoded.bytes.length; index++) {
            created.value.buffer.bytes[index] = decoded.bytes[index];
        }
        return normal({ kind: "object", object: created.value });
    }
    const result = new GuestObject(context.realm.objectPrototype);
    result.bootstrapDefine("read", {
        value: { kind: "number", value: decoded.read },
        writable: true,
        enumerable: true,
        configurable: true,
    });
    result.bootstrapDefine("written", {
        value: { kind: "number", value: decoded.bytes.length },
        writable: true,
        enumerable: true,
        configurable: true,
    });
    return normal({ kind: "object", object: result });
}

function decode(
    hex: boolean,
    setter: boolean,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    let target: GuestTypedArray | null = null;
    if (setter) {
        const checked = uint8Brand(receiver, context, loc);
        if (checked.type === "throw") {
            return checked;
        }
        target = checked.value;
        if (target.buffer.immutable) {
            return languageFailure(context.realm, "TypeError", "immutable ArrayBuffer", loc);
        }
    }
    const text = args.length === 0 ? UNDEFINED : args[0];
    if (text.kind !== "string") {
        return languageFailure(context.realm, "TypeError", "encoded input must be a string", loc);
    }
    const options: OptionsCompletion = hex
        ? { type: "normal", value: { alphabet: BASE64, handling: "loose", omitPadding: false } }
        : textOptions(args.length < 2 ? UNDEFINED : args[1], false, context, loc);
    if (options.type === "throw") {
        return options;
    }
    let capacity = Number.MAX_SAFE_INTEGER;
    if (target !== null) {
        const bounds = validateTypedArray(receiver, context, loc);
        if (bounds.type === "throw") {
            return bounds;
        }
        capacity = target.elementLength;
    }
    const decoded = hex
        ? decodeHex(text.value, capacity, context, loc)
        : decodeBase64(
              text.value,
              options.value.alphabet,
              options.value.handling,
              capacity,
              context,
              loc,
          );
    return decoded.type === "throw" ? decoded : finishDecode(decoded.value, target, context, loc);
}

function encodeBytes(
    array: GuestTypedArray,
    hex: boolean,
    options: TextOptions,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const parts: string[] = [];
    const bytes = array.buffer.bytes,
        offset = array.byteOffset,
        length = array.elementLength;
    const alphabet = options.alphabet;
    for (let index = 0; index < length; index += hex ? 1 : 3) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const first = bytes[offset + index];
        if (hex) {
            parts.push(
                "0123456789abcdef".charAt(first >> 4) + "0123456789abcdef".charAt(first & 15),
            );
            continue;
        }
        const second = index + 1 < length ? bytes[offset + index + 1] : 0;
        const third = index + 2 < length ? bytes[offset + index + 2] : 0;
        // charAt retains a static string type in the pinned compiler; indexed
        // string concatenation otherwise introduces a dynamic addition.
        let chunk =
            alphabet.charAt(first >> 2) + alphabet.charAt(((first & 3) << 4) | (second >> 4));
        if (index + 1 < length) {
            chunk += alphabet.charAt(((second & 15) << 2) | (third >> 6));
        } else if (!options.omitPadding) {
            chunk += "=";
        }
        if (index + 2 < length) {
            chunk += alphabet.charAt(third & 63);
        } else if (!options.omitPadding) {
            chunk += "=";
        }
        parts.push(chunk);
    }
    return normal({ kind: "string", value: parts.join("") });
}

function encode(
    hex: boolean,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const checked = uint8Brand(receiver, context, loc);
    if (checked.type === "throw") {
        return checked;
    }
    const options: OptionsCompletion = hex
        ? { type: "normal", value: { alphabet: BASE64, handling: "loose", omitPadding: false } }
        : textOptions(args.length === 0 ? UNDEFINED : args[0], true, context, loc);
    if (options.type === "throw") {
        return options;
    }
    const bounds = validateTypedArray(receiver, context, loc);
    if (bounds.type === "throw") {
        return bounds;
    }
    return encodeBytes(checked.value, hex, options.value, context, loc);
}

export function registerUint8ArrayText(realm: Realm): void {
    const constructor = realm.binary.typedArrayConstructors.get("Uint8"),
        proto = realm.binary.typedArrayPrototypes.get("Uint8");
    if (constructor === undefined || proto === undefined) {
        throw new Error("missing Uint8Array intrinsic");
    }
    realm.registerBuiltin(constructor, "fromBase64", 1, (receiver, args, context, loc) =>
        decode(false, false, receiver, args, context, loc),
    );
    realm.registerBuiltin(constructor, "fromHex", 1, (receiver, args, context, loc) =>
        decode(true, false, receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "setFromBase64", 1, (receiver, args, context, loc) =>
        decode(false, true, receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "setFromHex", 1, (receiver, args, context, loc) =>
        decode(true, true, receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "toBase64", 0, (receiver, args, context, loc) =>
        encode(false, receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "toHex", 0, (receiver, args, context, loc) =>
        encode(true, receiver, args, context, loc),
    );
}
