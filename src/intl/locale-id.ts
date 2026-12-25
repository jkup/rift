import { canonicalExtensionValue } from "./locale-aliases.js";
import {
    backendLocale,
    restoreLocaleLanguage,
    completeLikelySubtags,
    restoreCompoundTrueValues,
} from "./locale-adapter.js";

// ScriptC binds this declaration to the pinned C bridge. The Node entry point
// installs the same bridge through Node-API; neither lane uses the host's Intl.
declare function riftIcuLocale(
    input: string,
    operation: number,
    output: (text: string) => void,
): number;

function extensionKey(extension: string, part: string): boolean {
    if (part.length !== 2) {
        return false;
    }
    return extension === "u" || (part.charCodeAt(1) >= 48 && part.charCodeAt(1) <= 57);
}

function canonicalExtension(extension: string, parts: string[]): string[] {
    const result: string[] = [];
    let index = 0;
    // Preserve u attributes or t language/script/region/variants, already
    // canonicalized and sorted by ICU4X, before processing keyword values.
    while (index < parts.length && !extensionKey(extension, parts[index])) {
        result.push(parts[index++]);
    }
    while (index < parts.length) {
        const key = parts[index++];
        const start = index;
        while (index < parts.length && !extensionKey(extension, parts[index])) {
            index++;
        }
        const value = canonicalExtensionValue(extension, key, parts.slice(start, index).join("-"));
        result.push(key);
        if (value !== "") {
            result.push(value);
        }
    }
    return result;
}

function canonicalExtensions(locale: string): string {
    const parts = locale.split("-");
    const result: string[] = [];
    let index = 0;
    while (index < parts.length) {
        const part = parts[index++];
        result.push(part);
        if (part === "x") {
            return result.concat(parts.slice(index)).join("-");
        }
        if (part !== "u" && part !== "t") {
            continue;
        }
        const start = index;
        while (index < parts.length && parts[index].length !== 1) {
            index++;
        }
        const extension = canonicalExtension(part, parts.slice(start, index));
        for (const subtag of extension) {
            result.push(subtag);
        }
    }
    return result.join("-");
}

// Callers charge the guest work budget before passing an indivisible string to
// ICU4X. Null denotes an invalid Unicode locale identifier, never a backend error.
function backendOperation(input: string, operation: number): string | null {
    let result = "";
    const status = riftIcuLocale(input, operation, (text: string): void => {
        result = text;
    });
    if (status === 1) {
        return null;
    }
    if (status !== 0 || result === "") {
        throw new Error("ICU4X locale bridge failed");
    }
    return result;
}

// Information queries use short tags built from validated script or region
// subtags. Their output is bridge data, not another locale identifier.
export function localeInfoData(input: string, kind: "text" | "week"): string {
    const result = backendOperation(input, kind === "text" ? 3 : 4);
    if (result === null) {
        throw new Error("ICU4X rejected a locale information query");
    }
    return result;
}

export function canonicalLocaleId(input: string, operation = 0): string | null {
    const prepared = backendLocale(input);
    let result = backendOperation(prepared.text, operation === 2 ? 1 : operation);
    if (result === null) {
        return null;
    }
    if (operation === 1 || operation === 2) {
        result = completeLikelySubtags(result);
    }
    if (operation === 2) {
        const minimal = backendOperation(result, 2);
        if (minimal === null) {
            throw new Error("ICU4X rejected its own maximized locale");
        }
        result = minimal;
    }
    const canonical = canonicalExtensions(restoreLocaleLanguage(result, prepared));
    return restoreCompoundTrueValues(input, canonical);
}
