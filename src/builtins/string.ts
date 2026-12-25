import { getPrototypeFromConstructor } from "../constructor-prototype.js";
import type { Realm } from "../realm.js";
import { GuestStringObject } from "../primitive-objects.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type ThrowCompletion,
    type GuestObject,
    type OperationContext,
    type ValueCompletion,
    type Value,
} from "../runtime.js";
import {
    stringLength,
    stringUnit,
    stringCodeUnit,
    stringSlice,
    stringIndexOf,
    stringLastIndexOf,
    stringJoin,
    isStringWhitespace,
    stringLowerCase,
    stringUpperCase,
    stringRepeat,
    stringConcat,
    stringCompare,
    stringNormalize,
    type NormalizationForm,
    type GuestString,
} from "../strings.js";
import type { Location } from "../syntax.js";
import { toPrimitive } from "../primitive-conversion.js";
import {
    toString,
    toNumber,
    toIntegerOrInfinity,
    toLength,
    type NumberCompletion,
} from "../conversion.js";
import { symbolDescriptiveString } from "../symbols.js";
import { registerStringConstruction } from "./string-construction.js";

export function coerceString(
    value: Value,
    context: OperationContext,
    loc: Location,
): StringCompletion {
    const primitive = toPrimitive(value, "string", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    return toString(primitive.value, loc, context.realm);
}

function stringArgument(args: Value[], context: OperationContext, loc: Location): StringCompletion {
    if (args.length === 0) {
        return { type: "normal", value: "" };
    }
    return coerceString(args[0], context, loc);
}

function constructString(
    callee: GuestObject,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const converted = stringArgument(args, context, loc);
    if (converted.type === "throw") {
        return converted;
    }
    // Conversion completes before prototype lookup or any allocation charge.
    const prototype = getPrototypeFromConstructor(callee, "String", context, loc);
    if (prototype.type === "throw") {
        return prototype;
    }
    const proto = prototype.value;
    const allocation = context.tick(loc);
    if (allocation.type === "throw") {
        return allocation;
    }
    return normal({ kind: "object", object: new GuestStringObject(converted.value, proto) });
}

export function registerString(realm: Realm): void {
    const constructor = realm.createBuiltinConstructor(
        "String",
        1,
        (_receiver, args, context, loc) => {
            // Only the original primitive Symbol has the String-call exception.
            if (args.length !== 0 && args[0].kind === "symbol") {
                return normal({ kind: "string", value: symbolDescriptiveString(args[0].value) });
            }
            const converted = stringArgument(args, context, loc);
            if (converted.type === "throw") {
                return converted;
            }
            return normal({ kind: "string", value: converted.value });
        },
        (_callee, newTarget, args, context, loc) => constructString(newTarget, args, context, loc),
    );
    constructor.bootstrapDefine("prototype", {
        value: { kind: "object", object: realm.stringPrototype },
        writable: false,
        enumerable: false,
        configurable: false,
    });
    realm.stringPrototype.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        enumerable: false,
        configurable: true,
    });
    realm.defineScriptGlobal("String", {
        value: { kind: "object", object: constructor },
        writable: true,
        enumerable: false,
        configurable: true,
    });
    registerStringConstruction(realm, constructor);
}

export type StringCompletion = { type: "normal"; value: GuestString } | ThrowCompletion;

export function thisStringValue(
    input: Value,
    loc: Location,
    realm: Realm | null,
): StringCompletion {
    if (input.kind === "string") {
        return { type: "normal", value: input.value };
    }
    // Genuine slots survive relinking; the String prototype itself has one.
    if (input.kind === "object" && input.object instanceof GuestStringObject) {
        return { type: "normal", value: input.object.stringData };
    }
    return languageFailure(realm, "TypeError", "receiver is not a string", loc);
}

export function registerStringConversions(realm: Realm): void {
    realm.registerBuiltin(realm.stringPrototype, "toString", 0, (receiver, _args, context, loc) => {
        const result = thisStringValue(receiver, loc, context.realm);
        if (result.type === "throw") {
            return result;
        }
        return normal({ kind: "string", value: result.value });
    });
    realm.registerBuiltin(realm.stringPrototype, "valueOf", 0, (receiver, _args, context, loc) => {
        const result = thisStringValue(receiver, loc, context.realm);
        if (result.type === "throw") {
            return result;
        }
        return normal({ kind: "string", value: result.value });
    });
}

export function checkStringReceiver(
    receiver: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind === "null" || receiver.kind === "undefined") {
        return languageFailure(
            context.realm,
            "TypeError",
            "cannot convert null or undefined to object",
            loc,
        );
    }
    return context.tick(loc);
}

export function stringReceiver(
    receiver: Value,
    context: OperationContext,
    loc: Location,
): StringCompletion {
    const checked = checkStringReceiver(receiver, context, loc);
    if (checked.type === "throw") {
        return checked;
    }
    return coerceString(receiver, context, loc);
}

function integerArgument(value: Value, context: OperationContext, loc: Location): NumberCompletion {
    const primitive = toPrimitive(value, "number", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    return toIntegerOrInfinity(primitive.value, loc, context.realm);
}

function sliceIndex(index: number, length: number): number {
    return Math.min(Math.max(index < 0 ? length + index : index, 0), length);
}

function chargeStringUnits(
    units: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    for (let i = 0; i < units; i++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
    }
    return normal();
}

function registerStringPadding(realm: Realm, name: string, start: boolean): void {
    realm.registerBuiltin(
        realm.stringPrototype,
        name,
        1,
        (receiver, args, context, loc): ValueCompletion => {
            const text = stringReceiver(receiver, context, loc);
            if (text.type === "throw") {
                return text;
            }
            const primitiveLength = toPrimitive(
                args.length === 0 ? UNDEFINED : args[0],
                "number",
                context,
                loc,
            );
            if (primitiveLength.type === "throw") {
                return primitiveLength;
            }
            const length = toLength(primitiveLength.value, loc, context.realm);
            if (length.type === "throw") {
                return length;
            }
            if (length.value <= stringLength(text.value)) {
                return normal({ kind: "string", value: text.value });
            }
            let filler = " ";
            if (args.length > 1 && args[1].kind !== "undefined") {
                const converted = coerceString(args[1], context, loc);
                if (converted.type === "throw") {
                    return converted;
                }
                filler = converted.value;
            }
            if (stringLength(filler) === 0) {
                return normal({ kind: "string", value: text.value });
            }
            const budget = chargeStringUnits(length.value, context, loc);
            if (budget.type === "throw") {
                return budget;
            }
            const needed = length.value - stringLength(text.value);
            const padding = stringConcat(
                stringRepeat(filler, Math.floor(needed / stringLength(filler))),
                stringSlice(filler, 0, needed % stringLength(filler)),
            );
            return normal({
                kind: "string",
                value: start
                    ? stringConcat(padding, text.value)
                    : stringConcat(text.value, padding),
            });
        },
    );
}

function registerStringTrim(realm: Realm, name: string, where: "start" | "end" | "both"): Value {
    return realm.registerBuiltin(
        realm.stringPrototype,
        name,
        0,
        (receiver, _args, context, loc): ValueCompletion => {
            const text = stringReceiver(receiver, context, loc);
            if (text.type === "throw") {
                return text;
            }
            let start = 0;
            let end = stringLength(text.value);
            if (where !== "end") {
                while (start < end && isStringWhitespace(stringCodeUnit(text.value, start))) {
                    const tick = context.tick(loc);
                    if (tick.type === "throw") {
                        return tick;
                    }
                    start++;
                }
            }
            if (where !== "start") {
                while (end > start && isStringWhitespace(stringCodeUnit(text.value, end - 1))) {
                    const tick = context.tick(loc);
                    if (tick.type === "throw") {
                        return tick;
                    }
                    end--;
                }
            }
            return normal({ kind: "string", value: stringSlice(text.value, start, end) });
        },
    );
}

function registerStringRange(realm: Realm, name: "substring" | "substr" | "slice"): void {
    realm.registerBuiltin(
        realm.stringPrototype,
        name,
        2,
        (receiver, args, context, loc): ValueCompletion => {
            const text = stringReceiver(receiver, context, loc);
            if (text.type === "throw") {
                return text;
            }
            const size = stringLength(text.value);
            const start = integerArgument(args.length === 0 ? UNDEFINED : args[0], context, loc);
            if (start.type === "throw") {
                return start;
            }
            const endOrLength: NumberCompletion =
                args.length < 2 || args[1].kind === "undefined"
                    ? { type: "normal", value: size }
                    : integerArgument(args[1], context, loc);
            if (endOrLength.type === "throw") {
                return endOrLength;
            }
            if (name === "slice") {
                const from = sliceIndex(start.value, size);
                const to = sliceIndex(endOrLength.value, size);
                return normal({ kind: "string", value: stringSlice(text.value, from, to) });
            }
            let from = Math.min(Math.max(start.value, 0), size);
            let to = Math.min(Math.max(endOrLength.value, 0), size);
            if (name === "substr") {
                from = sliceIndex(start.value, size);
                to = Math.min(from + to, size);
            } else if (from > to) {
                const saved = from;
                from = to;
                to = saved;
            }
            const budget = chargeStringUnits(to - from, context, loc);
            if (budget.type === "throw") {
                return budget;
            }
            return normal({ kind: "string", value: stringSlice(text.value, from, to) });
        },
    );
}

function codePointAt(text: GuestString, index: number): number {
    const first = stringCodeUnit(text, index);
    if (first >= 0xd800 && first <= 0xdbff && index + 1 < stringLength(text)) {
        const second = stringCodeUnit(text, index + 1);
        if (second >= 0xdc00 && second <= 0xdfff) {
            return 0x10000 + (first - 0xd800) * 0x400 + second - 0xdc00;
        }
    }
    return first;
}

function registerStringCharacter(
    realm: Realm,
    name: "at" | "charAt" | "charCodeAt" | "codePointAt",
): void {
    realm.registerBuiltin(
        realm.stringPrototype,
        name,
        1,
        (receiver, args, context, loc): ValueCompletion => {
            const text = stringReceiver(receiver, context, loc);
            if (text.type === "throw") {
                return text;
            }
            const position = integerArgument(args.length === 0 ? UNDEFINED : args[0], context, loc);
            if (position.type === "throw") {
                return position;
            }
            const length = stringLength(text.value);
            let index = position.value;
            if (name === "at" && index < 0) {
                index += length;
            }
            if (index < 0 || index >= length) {
                if (name === "charAt") {
                    return normal({ kind: "string", value: "" });
                }
                if (name === "charCodeAt") {
                    return normal({ kind: "number", value: NaN });
                }
                return normal(UNDEFINED);
            }
            if (name === "charCodeAt") {
                return normal({ kind: "number", value: stringCodeUnit(text.value, index) });
            }
            if (name === "codePointAt") {
                return normal({ kind: "number", value: codePointAt(text.value, index) });
            }
            return normal({ kind: "string", value: stringUnit(text.value, index) });
        },
    );
}

function lastIndexPosition(
    value: Value,
    context: OperationContext,
    loc: Location,
): NumberCompletion {
    const primitive = toPrimitive(value, "number", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const numeric = toNumber(primitive.value, loc, context.realm);
    if (numeric.type === "throw") {
        return numeric;
    }
    // lastIndexOf starts at the end for NaN, including an omitted position.
    return toIntegerOrInfinity(
        { kind: "number", value: Number.isNaN(numeric.value) ? Infinity : numeric.value },
        loc,
        context.realm,
    );
}

function registerStringIndexOf(realm: Realm, name: "indexOf" | "lastIndexOf"): void {
    realm.registerBuiltin(
        realm.stringPrototype,
        name,
        1,
        (receiver, args, context, loc): ValueCompletion => {
            const text = stringReceiver(receiver, context, loc);
            if (text.type === "throw") {
                return text;
            }
            const search = coerceString(args.length === 0 ? UNDEFINED : args[0], context, loc);
            if (search.type === "throw") {
                return search;
            }
            const from = args.length < 2 ? UNDEFINED : args[1];
            const position =
                name === "lastIndexOf"
                    ? lastIndexPosition(from, context, loc)
                    : integerArgument(from, context, loc);
            if (position.type === "throw") {
                return position;
            }
            const start = Math.min(Math.max(position.value, 0), stringLength(text.value));
            const index =
                name === "lastIndexOf"
                    ? stringLastIndexOf(text.value, search.value, start)
                    : stringIndexOf(text.value, search.value, start);
            return normal({ kind: "number", value: index });
        },
    );
}

function repeatString(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const text = stringReceiver(receiver, context, loc);
    if (text.type === "throw") {
        return text;
    }
    const count = integerArgument(args.length === 0 ? UNDEFINED : args[0], context, loc);
    if (count.type === "throw") {
        return count;
    }
    if (count.value < 0 || count.value === Infinity) {
        return languageFailure(context.realm, "RangeError", "invalid repeat count", loc);
    }
    if (count.value === 0 || stringLength(text.value) === 0) {
        return normal({ kind: "string", value: "" });
    }
    const units = stringLength(text.value) * count.value;
    const budget = chargeStringUnits(units, context, loc);
    if (budget.type === "throw") {
        return budget;
    }
    return normal({ kind: "string", value: stringRepeat(text.value, count.value) });
}

function normalizeString(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const text = stringReceiver(receiver, context, loc);
    if (text.type === "throw") {
        return text;
    }
    let form: NormalizationForm = "NFC";
    if (args.length !== 0 && args[0].kind !== "undefined") {
        const converted = coerceString(args[0], context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        const name = converted.value;
        if (name !== "NFC" && name !== "NFD" && name !== "NFKC" && name !== "NFKD") {
            return languageFailure(context.realm, "RangeError", "invalid normalization form", loc);
        }
        form = name;
    }
    return normal({ kind: "string", value: stringNormalize(text.value, form) });
}

function localeCompare(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const text = stringReceiver(receiver, context, loc);
    if (text.type === "throw") {
        return text;
    }
    const other = coerceString(args.length === 0 ? UNDEFINED : args[0], context, loc);
    if (other.type === "throw") {
        return other;
    }
    return normal({
        kind: "number",
        value: stringCompare(
            stringNormalize(text.value, "NFC"),
            stringNormalize(other.value, "NFC"),
        ),
    });
}

function concatStrings(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const text = stringReceiver(receiver, context, loc);
    if (text.type === "throw") {
        return text;
    }
    const parts: GuestString[] = [text.value];
    for (const argument of args) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const converted = coerceString(argument, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        parts.push(converted.value);
    }
    return normal({ kind: "string", value: stringJoin(parts) });
}

function registerCaseConversions(realm: Realm): void {
    for (const name of ["toLowerCase", "toLocaleLowerCase", "toUpperCase", "toLocaleUpperCase"]) {
        realm.registerBuiltin(
            realm.stringPrototype,
            name,
            0,
            (receiver, _args, context, loc): ValueCompletion => {
                const text = stringReceiver(receiver, context, loc);
                if (text.type === "throw") {
                    return text;
                }
                const lower = name === "toLowerCase" || name === "toLocaleLowerCase";
                return normal({
                    kind: "string",
                    value: lower ? stringLowerCase(text.value) : stringUpperCase(text.value),
                });
            },
        );
    }
}

export function registerStringMethods(realm: Realm): void {
    if (realm.profile === "script") {
        registerStringCharacter(realm, "at");
        registerStringRange(realm, "substring");
        registerStringRange(realm, "substr");
        registerStringPadding(realm, "padStart", true);
        registerStringPadding(realm, "padEnd", false);
        // ScriptC needs full-arity callbacks here to avoid dynamic adapters for ValueCompletion.
        realm.registerBuiltin(realm.stringPrototype, "repeat", 1, (receiver, args, context, loc) =>
            repeatString(receiver, args, context, loc),
        );
        registerStringCharacter(realm, "codePointAt");
        registerStringTrim(realm, "trim", "both");
        const trimStart = registerStringTrim(realm, "trimStart", "start");
        const trimEnd = registerStringTrim(realm, "trimEnd", "end");
        realm.stringPrototype.bootstrapDefine("trimLeft", {
            value: trimStart,
            writable: true,
            configurable: true,
        });
        realm.stringPrototype.bootstrapDefine("trimRight", {
            value: trimEnd,
            writable: true,
            configurable: true,
        });
        registerCaseConversions(realm);
        realm.registerBuiltin(
            realm.stringPrototype,
            "normalize",
            0,
            (receiver, args, context, loc) => normalizeString(receiver, args, context, loc),
        );
        realm.registerBuiltin(
            realm.stringPrototype,
            "localeCompare",
            1,
            (receiver, args, context, loc) => localeCompare(receiver, args, context, loc),
        );
        realm.registerBuiltin(realm.stringPrototype, "concat", 1, (receiver, args, context, loc) =>
            concatStrings(receiver, args, context, loc),
        );
        registerStringIndexOf(realm, "lastIndexOf");
    }
    registerStringIndexOf(realm, "indexOf");
    registerStringCharacter(realm, "charAt");
    registerStringCharacter(realm, "charCodeAt");
    registerStringRange(realm, "slice");
}
