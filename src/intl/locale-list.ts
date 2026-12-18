import { canonicalLocaleId } from "./locale-id.js";
import { GuestLocale } from "./locale-object.js";
import { toPrimitive } from "../primitive-conversion.js";
import { toString, numberToString, type StringCompletion } from "../conversion.js";
import { lengthOfArrayLike } from "../array-like.js";
import { toObject } from "../object-conversion.js";
import {
    languageFailure,
    type Value,
    type OperationContext,
    type ThrowCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

export function localeTag(
    value: Value,
    context: OperationContext,
    loc: Location,
): StringCompletion {
    if (value.kind === "object" && value.object instanceof GuestLocale) {
        return { type: "normal", value: value.object.locale };
    }
    if (value.kind !== "object" && value.kind !== "string") {
        return languageFailure(
            context.realm,
            "TypeError",
            "locale must be a string or object",
            loc,
        );
    }
    const primitive = toPrimitive(value, "string", context, loc);
    return primitive.type === "throw" ? primitive : toString(primitive.value, loc, context.realm);
}

export function canonicalLocale(
    tag: string,
    context: OperationContext,
    loc: Location,
    operation = 0,
): StringCompletion {
    for (let index = 0; index < tag.length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
    }
    const canonical = canonicalLocaleId(tag, operation);
    if (canonical === null) {
        return languageFailure(context.realm, "RangeError", "invalid locale identifier", loc);
    }
    return { type: "normal", value: canonical };
}

type LocaleListCompletion = { type: "normal"; value: string[] } | ThrowCompletion;

export function canonicalizeLocaleList(
    locales: Value,
    context: OperationContext,
    loc: Location,
): LocaleListCompletion {
    if (locales.kind === "undefined") {
        return { type: "normal", value: [] };
    }
    if (
        locales.kind === "string" ||
        (locales.kind === "object" && locales.object instanceof GuestLocale)
    ) {
        const tag = localeTag(locales, context, loc);
        if (tag.type === "throw") {
            return tag;
        }
        const canonical = canonicalLocale(tag.value, context, loc);
        return canonical.type === "throw"
            ? canonical
            : { type: "normal", value: [canonical.value] };
    }
    const object = toObject(locales, context, loc);
    if (object.type === "throw") {
        return object;
    }
    const length = lengthOfArrayLike(object.value, context, loc);
    if (length.type === "throw") {
        return length;
    }
    const seen: string[] = [];
    for (let index = 0; index < length.value; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const key = numberToString(index);
        const present = object.value.internalHasProperty(key, loc, context);
        if (present.type === "throw") {
            return present;
        }
        if (!present.value) {
            continue;
        }
        const item = object.value.internalGet(
            key,
            { kind: "object", object: object.value },
            context,
            loc,
        );
        if (item.type === "throw") {
            return item;
        }
        const tag = localeTag(item.value, context, loc);
        if (tag.type === "throw") {
            return tag;
        }
        const canonical = canonicalLocale(tag.value, context, loc);
        if (canonical.type === "throw") {
            return canonical;
        }
        if (!seen.includes(canonical.value)) {
            seen.push(canonical.value);
        }
    }
    return { type: "normal", value: seen };
}
