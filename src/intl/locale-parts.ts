export type LocaleParts = {
    language: string;
    script: string;
    region: string;
    variants: string;
    extensions: string;
    baseName: string;
};

export function localeParts(locale: string): LocaleParts {
    const parts = locale.split("-");
    let index = 1;
    let script = "",
        region = "";
    if (index < parts.length && parts[index].length === 4 && asciiLetters(parts[index])) {
        script = parts[index++];
    }
    if (index < parts.length && (parts[index].length === 2 || parts[index].length === 3)) {
        region = parts[index++];
    }
    const start = index;
    while (index < parts.length && parts[index].length !== 1) {
        index++;
    }
    return {
        language: parts[0],
        script,
        region,
        variants: parts.slice(start, index).join("-"),
        extensions: index === parts.length ? "" : "-" + parts.slice(index).join("-"),
        baseName: parts.slice(0, index).join("-"),
    };
}

export function asciiLetters(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (!(code >= 65 && code <= 90) && !(code >= 97 && code <= 122)) {
            return false;
        }
    }
    return text.length !== 0;
}

function asciiDigits(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code < 48 || code > 57) {
            return false;
        }
    }
    return text.length !== 0;
}

function asciiAlphanumeric(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        const part = text.charAt(i);
        if (!asciiLetters(part) && !asciiDigits(part)) {
            return false;
        }
    }
    return text.length !== 0;
}

export function validLocaleOption(name: string, text: string): boolean {
    if (name === "language") {
        return text.length >= 2 && text.length <= 8 && text.length !== 4 && asciiLetters(text);
    }
    if (name === "script") {
        return text.length === 4 && asciiLetters(text);
    }
    if (name === "region") {
        return (
            (text.length === 2 && asciiLetters(text)) || (text.length === 3 && asciiDigits(text))
        );
    }
    const seen = new Set<string>();
    for (const part of text.split("-")) {
        if (!asciiAlphanumeric(part) || part.length > 8) {
            return false;
        }
        if (name !== "variants") {
            if (part.length < 3) {
                return false;
            }
            continue;
        }
        const variant = part.toLowerCase();
        if (
            (part.length < 5 && !(part.length === 4 && asciiDigits(part.charAt(0)))) ||
            seen.has(variant)
        ) {
            return false;
        }
        seen.add(variant);
    }
    return true;
}

export type UnicodeExtension = {
    withoutUnicode: string;
    attributes: string[];
    keywords: Map<string, string>;
};

export function unicodeExtension(locale: string): UnicodeExtension {
    const parts = locale.split("-");
    let start = -1;
    for (let i = 1; i < parts.length; i++) {
        if (parts[i] === "x") {
            break;
        }
        if (parts[i] === "u") {
            start = i;
            break;
        }
    }
    const keywords = new Map<string, string>(),
        attributes: string[] = [];
    if (start === -1) {
        return { withoutUnicode: locale, attributes, keywords };
    }
    let end = start + 1;
    while (end < parts.length && parts[end].length !== 1) {
        end++;
    }
    let index = start + 1;
    while (index < end && parts[index].length !== 2) {
        attributes.push(parts[index++]);
    }
    while (index < end) {
        const key = parts[index++];
        const valueStart = index;
        while (index < end && parts[index].length !== 2) {
            index++;
        }
        if (!keywords.has(key)) {
            keywords.set(key, parts.slice(valueStart, index).join("-"));
        }
    }
    return {
        withoutUnicode: parts.slice(0, start).concat(parts.slice(end)).join("-"),
        attributes,
        keywords,
    };
}

export function insertUnicodeExtension(record: UnicodeExtension): string {
    const parts = record.attributes.slice();
    for (const [key, value] of record.keywords) {
        parts.push(key);
        if (value !== "") {
            parts.push(value);
        }
    }
    if (parts.length === 0) {
        return record.withoutUnicode;
    }
    let end = record.withoutUnicode.length;
    const subtags = record.withoutUnicode.split("-");
    let offset = subtags[0].length;
    for (let index = 1; index < subtags.length; index++) {
        const subtag = subtags[index];
        // Numeric ASCII comparison avoids ScriptC's dynamic string relational helper.
        if (subtag.length === 1 && subtag.charCodeAt(0) >= 118) {
            end = offset;
            break;
        }
        offset += 1 + subtag.length;
    }
    return (
        record.withoutUnicode.slice(0, end) +
        "-u-" +
        parts.join("-") +
        record.withoutUnicode.slice(end)
    );
}
