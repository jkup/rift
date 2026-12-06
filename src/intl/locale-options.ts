import { toString } from "../conversion.js";
import { toPrimitive } from "../primitive-conversion.js";
import { toObject, type ObjectCompletion } from "../object-conversion.js";
import {
    truthy,
    languageFailure,
    GuestObject,
    type Value,
    type OperationContext,
    type ThrowCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";
import {
    localeParts,
    validLocaleOption,
    unicodeExtension,
    insertUnicodeExtension,
} from "./locale-parts.js";
import { canonicalExtensionValue } from "./locale-aliases.js";
import { canonicalLocale } from "./locale-list.js";
import type { StringCompletion } from "../conversion.js";

export function intlOptions(
    value: Value,
    context: OperationContext,
    loc: Location,
): ObjectCompletion {
    return value.kind === "undefined"
        ? { type: "normal", value: new GuestObject(null) }
        : toObject(value, context, loc);
}

export function localeStringOption(
    options: GuestObject,
    name: string,
    context: OperationContext,
    loc: Location,
): { type: "normal"; value: string | null } | ThrowCompletion {
    const value = options.internalGet(name, { kind: "object", object: options }, context, loc);
    if (value.type === "throw") {
        return value;
    }
    if (value.value.kind === "undefined") {
        return { type: "normal", value: null };
    }
    if (name === "numeric") {
        return { type: "normal", value: truthy(value.value) ? "true" : "false" };
    }
    const primitive = toPrimitive(value.value, "string", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const text = toString(primitive.value, loc, context.realm);
    if (text.type === "throw") {
        return text;
    }
    // Charge before scanning an arbitrarily large option value.
    for (let index = 0; index < text.value.length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
    }
    return { type: "normal", value: text.value };
}

export function updateLocaleLanguage(
    tag: string,
    options: GuestObject,
    context: OperationContext,
    loc: Location,
): StringCompletion {
    const original = localeParts(tag);
    const values = [original.language, original.script, original.region, original.variants];
    const names = ["language", "script", "region", "variants"];
    for (let index = 0; index < names.length; index++) {
        const option = localeStringOption(options, names[index], context, loc);
        if (option.type === "throw") {
            return option;
        }
        if (option.value === null) {
            continue;
        }
        if (!validLocaleOption(names[index], option.value)) {
            return languageFailure(
                context.realm,
                "RangeError",
                "invalid locale " + names[index],
                loc,
            );
        }
        values[index] = option.value;
    }
    const present: string[] = [];
    for (const value of values) {
        if (value !== "") {
            present.push(value);
        }
    }
    return { type: "normal", value: present.join("-") + original.extensions };
}

export function localeKeyword(key: string, value: string): string {
    if (key === "fw" && value.length === 1 && value >= "0" && value <= "7") {
        const weekdays = ["sun", "mon", "tue", "wed", "thu", "fri", "sat", "sun"];
        return weekdays[value.charCodeAt(0) - 48];
    }
    return value;
}

export function applyLocaleKeywords(
    tag: string,
    options: GuestObject,
    context: OperationContext,
    loc: Location,
): { type: "normal"; locale: string; keywords: Map<string, string> } | ThrowCompletion {
    const extension = unicodeExtension(tag);
    const names = [
        "calendar",
        "collation",
        "firstDayOfWeek",
        "hourCycle",
        "caseFirst",
        "numeric",
        "numberingSystem",
    ];
    const keys = ["ca", "co", "fw", "hc", "kf", "kn", "nu"];
    for (let index = 0; index < keys.length; index++) {
        const option = localeStringOption(options, names[index], context, loc);
        if (option.type === "throw") {
            return option;
        }
        if (option.value === null) {
            continue;
        }
        const value = localeKeyword(keys[index], option.value);
        let valid = validLocaleOption("type", value);
        if (keys[index] === "hc") {
            valid = ["h11", "h12", "h23", "h24"].includes(value);
        } else if (keys[index] === "kf") {
            valid = ["upper", "lower", "false"].includes(value);
        }
        if (!valid) {
            return languageFailure(
                context.realm,
                "RangeError",
                "invalid locale " + names[index],
                loc,
            );
        }
        extension.keywords.set(
            keys[index],
            canonicalExtensionValue("u", keys[index], value.toLowerCase()),
        );
    }
    const canonical = canonicalLocale(insertUnicodeExtension(extension), context, loc);
    if (canonical.type === "throw") {
        return canonical;
    }
    return { type: "normal", locale: canonical.value, keywords: extension.keywords };
}
