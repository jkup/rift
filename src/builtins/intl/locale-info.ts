import { arrayFromList } from "../../array-create.js";
import { canonicalLocaleId, localeInfoData } from "../../intl/locale-id.js";
import { localeObject, type GuestLocale } from "../../intl/locale-object.js";
import { localeParts, validLocaleOption, type LocaleParts } from "../../intl/locale-parts.js";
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
    return region;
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
    const region =
        subdivisionRegion(locale.keywords.get("rg")) ||
        parts.region ||
        subdivisionRegion(locale.keywords.get("sd")) ||
        likelySubtag(parts, "region") ||
        "001";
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
    for (const name of ["getTextInfo", "getWeekInfo"]) {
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
                return name === "getTextInfo"
                    ? textInfo(parts, context.realm)
                    : weekInfo(locale, parts, context, loc);
            },
        );
    }
}
