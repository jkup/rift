import {
    asciiLetters,
    localeParts,
    unicodeExtension,
    insertUnicodeExtension,
} from "./locale-parts.js";
import { defaultLikelySubtags } from "./locale-aliases.js";

function transformLanguageIndex(parts: string[]): number {
    for (let index = 1; index < parts.length; index++) {
        const part = parts[index].toLowerCase();
        if (part === "x") {
            break;
        }
        if (part === "t" && index + 1 < parts.length) {
            return index + 1;
        }
    }
    return -1;
}

function extendedLanguage(part: string): boolean {
    return part.length >= 5 && part.length <= 8 && asciiLetters(part);
}

export type BackendLocale = { text: string; language: string; transformLanguage: string };

// ICU4X's Language stores only 2–3 letters; ECMA-402 also admits 5–8 letters.
// Those longer tags have no CLDR language data. Preserve them, using unassigned
// zzz only while ICU4X validates/canonicalizes the remaining components. Never
// use und, which would request language inference during likely-subtag expansion.
export function backendLocale(input: string): BackendLocale {
    const parts = input.split("-");
    let language = "",
        transformLanguage = "";
    if (extendedLanguage(parts[0])) {
        language = parts[0].toLowerCase();
        parts[0] = "zzz";
    }
    const index = transformLanguageIndex(parts);
    if (index !== -1 && extendedLanguage(parts[index])) {
        transformLanguage = parts[index].toLowerCase();
        parts[index] = "zzz";
    }
    return { text: parts.join("-"), language, transformLanguage };
}

export function restoreLocaleLanguage(output: string, input: BackendLocale): string {
    const parts = output.split("-");
    if (input.language !== "") {
        parts[0] = input.language;
    }
    if (input.transformLanguage !== "") {
        const index = transformLanguageIndex(parts);
        if (index === -1) {
            throw new Error("ICU4X removed the transformed language");
        }
        parts[index] = input.transformLanguage;
    }
    return parts.join("-");
}

// ICU4X 2.4 omits the bare-und fallback after its script/region lookups. Complete
// that final lookup from the same pinned CLDR release, preserving supplied fields.
export function completeLikelySubtags(locale: string): string {
    const parts = localeParts(locale);
    if (parts.language !== "und") {
        return locale;
    }
    const fallback = localeParts(defaultLikelySubtags);
    const script = parts.script === "" ? fallback.script : parts.script;
    const region = parts.region === "" ? fallback.region : parts.region;
    const variants = parts.variants === "" ? "" : "-" + parts.variants;
    return fallback.language + "-" + script + "-" + region + variants + parts.extensions;
}

// ICU4X's Unicode Value removes every true subtag. ECMA-402 removes only a whole
// value equal to true. Restore compound values after validation, retaining the
// first occurrence of duplicate keywords and the canonical extension ordering.
export function restoreCompoundTrueValues(input: string, output: string): string {
    const original = unicodeExtension(input.toLowerCase());
    const canonical = unicodeExtension(output);
    let changed = false;
    for (const [key, value] of original.keywords) {
        if (value !== "true" && value.split("-").includes("true")) {
            canonical.keywords.set(key, value);
            changed = true;
        }
    }
    return changed ? insertUnicodeExtension(canonical) : output;
}
