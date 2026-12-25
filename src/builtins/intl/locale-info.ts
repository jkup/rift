import { arrayFromList } from "../../array-create.js";
import { canonicalLocaleId, localeInfoData } from "../../intl/locale-id.js";
import { localeCollations, localeNumberingSystems } from "../../intl/locale-language-data.js";
import { localeObject, type GuestLocale } from "../../intl/locale-object.js";
import { localeParts, validLocaleOption, type LocaleParts } from "../../intl/locale-parts.js";
import {
    calendarPreferences,
    hourCyclePreferences,
    weekRegions,
} from "../../intl/locale-preferences.js";
import { regionTimeZones } from "../../intl/locale-time-zones.js";
import type { Realm } from "../../realm.js";
import {
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../../runtime.js";
import type { Location } from "../../syntax.js";

function likelySubtag(parts: LocaleParts, field: "script" | "region"): string {
    const maximal = canonicalLocaleId(parts.baseName, 1);
    if (maximal === null) {
        return "";
    }
    const expanded = localeParts(maximal);
    return field === "script" ? expanded.script : expanded.region;
}

function textInfo(parts: LocaleParts, realm: Realm): ValueCompletion {
    const script = parts.script || likelySubtag(parts, "script");
    let direction: Value = UNDEFINED;
    if (script !== "") {
        // ICU4X infers a replacement for Zzzz from the language. ECMA-402
        // infers only a missing script, so query the chosen script in isolation.
        const text = localeInfoData("und-" + script, "text");
        if (text === "rtl" || text === "ltr") {
            direction = { kind: "string", value: text };
        } else if (text !== "unknown") {
            throw new Error("invalid ICU4X direction");
        }
    }
    const info = realm.createObject();
    info.bootstrapDefine("direction", {
        value: direction,
        writable: true,
        enumerable: true,
        configurable: true,
    });
    return normal({ kind: "object", object: info });
}

// A subdivision consists of a region and a one-to-four character suffix
// within a single, already validated Unicode extension subtag.
function subdivisionRegion(value: string | undefined): string {
    if (value === undefined || value.includes("-")) {
        return "";
    }
    const length = validLocaleOption("region", value.slice(0, 2)) ? 2 : 3;
    const region = value.slice(0, length);
    if (
        value.length <= length ||
        value.length > length + 4 ||
        !validLocaleOption("region", region)
    ) {
        return "";
    }
    const canonical = canonicalLocaleId("und-" + region);
    if (canonical === null) {
        return "";
    }
    const parts = localeParts(canonical);
    return parts.region;
}

function preferredRegion(locale: GuestLocale, parts: LocaleParts): string {
    return (
        parts.region ||
        subdivisionRegion(locale.keywords.get("sd")) ||
        likelySubtag(parts, "region") ||
        "001"
    );
}

function calendars(locale: GuestLocale, parts: LocaleParts): string[] {
    const restricted = locale.keywords.get("ca");
    if (restricted !== undefined) {
        return [restricted];
    }
    const override = subdivisionRegion(locale.keywords.get("rg"));
    return (
        calendarPreferences.get(override) ??
        calendarPreferences.get(preferredRegion(locale, parts)) ?? ["gregory"]
    );
}

function regionalHourCycles(language: string, region: string): string[] | undefined {
    return hourCyclePreferences.get(language + "-" + region) ?? hourCyclePreferences.get(region);
}

function hourCycles(locale: GuestLocale, parts: LocaleParts): string[] {
    const restricted = locale.keywords.get("hc");
    if (restricted !== undefined) {
        return [restricted];
    }
    const override = subdivisionRegion(locale.keywords.get("rg"));
    return (
        regionalHourCycles(parts.language, override) ??
        regionalHourCycles(parts.language, preferredRegion(locale, parts)) ?? ["h23"]
    );
}

// LookupMatchingLocaleByPrefix uses the original tag, without maximizing
// the language or region. The generated tables contain no variant-specific rows.
function languagePreferences(locale: GuestLocale, parts: LocaleParts, key: "co" | "nu"): string[] {
    const restricted = locale.keywords.get(key);
    if (restricted !== undefined) {
        return [restricted];
    }
    const data = key === "co" ? localeCollations : localeNumberingSystems;
    const prefix = parts.script === "" ? parts.language : parts.language + "-" + parts.script;
    if (parts.region !== "") {
        const regional = data.get(prefix + "-" + parts.region);
        if (regional !== undefined) {
            return regional;
        }
    }
    const values = data.get(prefix) ?? data.get(parts.language) ?? data.get("und");
    if (values === undefined) {
        throw new Error("missing CLDR language defaults");
    }
    return values;
}

function stringArray(items: string[], context: OperationContext, loc: Location): ValueCompletion {
    const values: Value[] = [];
    for (const value of items) {
        values.push({ kind: "string", value });
    }
    return arrayFromList(values, context, loc);
}

function weekday(days: string, index: number): number {
    const day = days.charCodeAt(index) - 48;
    if (day < 1 || day > 7) {
        throw new Error("invalid ICU4X weekday");
    }
    return day;
}

function weekInfo(
    locale: GuestLocale,
    parts: LocaleParts,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const overrideRegion = subdivisionRegion(locale.keywords.get("rg"));
    const region = weekRegions.has(overrideRegion)
        ? overrideRegion
        : preferredRegion(locale, parts);
    const override = locale.keywords.get("fw");
    let tag = "und-" + region;
    if (override !== undefined && override.length === 3) {
        tag += "-u-fw-" + override;
    }
    // The first digit is the first day, followed by the weekend in ISO order.
    const days = localeInfoData(tag, "week");
    const firstDay = weekday(days, 0);
    const weekend: Value[] = [];
    for (let index = 1; index < days.length; index++) {
        weekend.push({ kind: "number", value: weekday(days, index) });
    }
    const array = arrayFromList(weekend, context, loc);
    if (array.type === "throw") {
        return array;
    }
    const info = context.realm.createObject();
    info.bootstrapDefine("firstDay", {
        value: { kind: "number", value: firstDay },
        writable: true,
        enumerable: true,
        configurable: true,
    });
    info.bootstrapDefine("weekend", {
        value: array.value,
        writable: true,
        enumerable: true,
        configurable: true,
    });
    return normal({ kind: "object", object: info });
}

export function registerLocaleInfo(realm: Realm): void {
    for (const name of [
        "getCalendars",
        "getCollations",
        "getHourCycles",
        "getNumberingSystems",
        "getTextInfo",
        "getTimeZones",
        "getWeekInfo",
    ] as const) {
        realm.registerBuiltin(
            realm.intl.localePrototype,
            name,
            0,
            (receiver, _args, context, loc): ValueCompletion => {
                const result = localeObject(receiver, context, loc);
                if (result.type === "throw") {
                    return result;
                }
                const locale = result.value;
                for (let index = 0; index < locale.locale.length; index++) {
                    const tick = context.tick(loc);
                    if (tick.type === "throw") {
                        return tick;
                    }
                }
                const parts = localeParts(locale.locale);
                switch (name) {
                    case "getCalendars":
                        return stringArray(calendars(locale, parts), context, loc);
                    case "getCollations":
                        return stringArray(languagePreferences(locale, parts, "co"), context, loc);
                    case "getHourCycles":
                        return stringArray(hourCycles(locale, parts), context, loc);
                    case "getNumberingSystems":
                        return stringArray(languagePreferences(locale, parts, "nu"), context, loc);
                    case "getTextInfo":
                        return textInfo(parts, context.realm);
                    case "getTimeZones":
                        // TimeZonesOfLocale uses only an explicit region subtag.
                        if (parts.region === "") {
                            return normal();
                        }
                        return stringArray(regionTimeZones.get(parts.region) ?? [], context, loc);
                    case "getWeekInfo":
                        return weekInfo(locale, parts, context, loc);
                }
            },
        );
    }
}
