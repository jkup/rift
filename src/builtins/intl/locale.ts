import type { Realm } from "../../realm.js";
import { registerLocaleInfo } from "./locale-info.js";
import { GuestLocale, localeObject } from "../../intl/locale-object.js";
import { localeTag, canonicalLocale } from "../../intl/locale-list.js";
import { localeParts, unicodeExtension } from "../../intl/locale-parts.js";
import {
    intlOptions,
    updateLocaleLanguage,
    applyLocaleKeywords,
} from "../../intl/locale-options.js";
import { getPrototypeFromConstructor } from "../../constructor-prototype.js";
import { wellKnownToStringTag } from "../../symbols.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type GuestObject,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../../runtime.js";
import type { Location } from "../../syntax.js";

function constructLocale(
    newTarget: GuestObject,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    // GetPrototypeFromConstructor is observable and precedes all tag/options work.
    const proto = getPrototypeFromConstructor(newTarget, "Intl.Locale", context, loc);
    if (proto.type === "throw") {
        return proto;
    }
    const tag = localeTag(args.length === 0 ? UNDEFINED : args[0], context, loc);
    if (tag.type === "throw") {
        return tag;
    }
    const options = intlOptions(args.length < 2 ? UNDEFINED : args[1], context, loc);
    if (options.type === "throw") {
        return options;
    }
    const canonical = canonicalLocale(tag.value, context, loc);
    if (canonical.type === "throw") {
        return canonical;
    }
    const language = updateLocaleLanguage(canonical.value, options.value, context, loc);
    if (language.type === "throw") {
        return language;
    }
    const keywords = applyLocaleKeywords(language.value, options.value, context, loc);
    if (keywords.type === "throw") {
        return keywords;
    }
    const tick = context.tick(loc);
    if (tick.type === "throw") {
        return tick;
    }
    return normal({
        kind: "object",
        object: new GuestLocale(keywords.locale, keywords.keywords, proto.value),
    });
}

function registerLocaleAccessors(realm: Realm): void {
    const names = [
        "baseName",
        "language",
        "script",
        "region",
        "variants",
        "calendar",
        "collation",
        "firstDayOfWeek",
        "hourCycle",
        "caseFirst",
        "numeric",
        "numberingSystem",
    ];
    const keys = ["", "", "", "", "", "ca", "co", "fw", "hc", "kf", "kn", "nu"];
    for (let index = 0; index < names.length; index++) {
        const name = names[index],
            key = keys[index];
        const getter = realm.createBuiltin(
            "get " + name,
            0,
            (receiver, _args, context, loc): ValueCompletion => {
                const result = localeObject(receiver, context, loc);
                if (result.type === "throw") {
                    return result;
                }
                const object = result.value;
                if (key !== "") {
                    const value = object.keywords.get(key);
                    if (key === "kn") {
                        return normal({ kind: "boolean", value: value === "" || value === "true" });
                    }
                    return normal(value === undefined ? UNDEFINED : { kind: "string", value });
                }
                const parts = localeParts(object.locale);
                let value = parts.baseName;
                if (name === "language") {
                    value = parts.language;
                } else if (name === "script") {
                    value = parts.script;
                } else if (name === "region") {
                    value = parts.region;
                } else if (name === "variants") {
                    value = parts.variants;
                }
                return normal(value === "" ? UNDEFINED : { kind: "string", value });
            },
        );
        realm.intl.localePrototype.bootstrapDefine(name, {
            get: { kind: "object", object: getter },
            enumerable: false,
            configurable: true,
        });
    }
}

function registerLocaleMethods(realm: Realm): void {
    for (const name of ["toString", "maximize", "minimize"]) {
        realm.registerBuiltin(
            realm.intl.localePrototype,
            name,
            0,
            (receiver, _args, context, loc): ValueCompletion => {
                const result = localeObject(receiver, context, loc);
                if (result.type === "throw") {
                    return result;
                }
                if (name === "toString") {
                    return normal({ kind: "string", value: result.value.locale });
                }
                const canonical = canonicalLocale(
                    result.value.locale,
                    context,
                    loc,
                    name === "maximize" ? 1 : 2,
                );
                if (canonical.type === "throw") {
                    return canonical;
                }
                const parts = unicodeExtension(canonical.value);
                return normal({
                    kind: "object",
                    object: new GuestLocale(
                        canonical.value,
                        parts.keywords,
                        context.realm.intl.localePrototype,
                    ),
                });
            },
        );
    }
}

export function registerLocale(realm: Realm, namespace: GuestObject): void {
    const constructor = realm.createBuiltinConstructor(
        "Locale",
        1,
        (_receiver, _args, context, loc): ValueCompletion =>
            languageFailure(context.realm, "TypeError", "Intl.Locale requires new", loc),
        (_callee, newTarget, args, context, loc): ValueCompletion =>
            constructLocale(newTarget, args, context, loc),
    );
    constructor.bootstrapDefine("prototype", {
        value: { kind: "object", object: realm.intl.localePrototype },
    });
    realm.intl.localePrototype.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    realm.intl.localePrototype.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "Intl.Locale" },
        configurable: true,
    });
    namespace.bootstrapDefine("Locale", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    registerLocaleAccessors(realm);
    registerLocaleMethods(realm);
    registerLocaleInfo(realm);
}
