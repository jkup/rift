import {
    unicodeIdentifierStart,
    unicodeIdentifierContinue,
} from "./unicode/unicode-identifiers.js";

export type IdentifierScan =
    | { kind: "ready"; text: string; end: number; escaped: boolean }
    | { kind: "invalid"; offset: number };

export function identifierStart(code: number): boolean {
    return (
        code === 36 ||
        code === 95 ||
        (code >= 65 && code <= 90) ||
        (code >= 97 && code <= 122) ||
        (code > 127 && unicodeIdentifierStart(code))
    );
}
export function identifierContinue(code: number): boolean {
    return (
        identifierStart(code) ||
        (code >= 48 && code <= 57) ||
        (code > 127 && unicodeIdentifierContinue(code))
    );
}
function hexDigitValue(code: number): number {
    if (code >= 48 && code <= 57) {
        return code - 48;
    } else if (code >= 65 && code <= 70) {
        return code - 55;
    } else if (code >= 97 && code <= 102) {
        return code - 87;
    } else {
        return -1;
    }
}
function scanUnicodeEscape(source: string, start: number): { code: number; end: number } | null {
    if (source.charAt(start + 1) !== "u") {
        return null;
    }
    let index = start + 2,
        code = 0,
        digits = 0;
    const braced = source.charAt(index) === "{";
    if (braced) {
        index++;
    }
    while (index < source.length && (braced ? source.charAt(index) !== "}" : digits < 4)) {
        const value = hexDigitValue(source.charCodeAt(index));
        if (value < 0) {
            return null;
        }
        code = code * 16 + value;
        if (code > 0x10ffff) {
            return null;
        }
        digits++;
        index++;
    }
    if (braced ? digits === 0 || source.charAt(index) !== "}" : digits !== 4) {
        return null;
    }
    return { code, end: braced ? index + 1 : index };
}

export function scanIdentifier(source: string, start: number): IdentifierScan {
    let index = start,
        rawStart = start,
        text = "",
        first = true,
        hasEscape = false;
    while (index < source.length) {
        const escaped = source.charAt(index) === "\\";
        const point = escaped ? scanUnicodeEscape(source, index) : null;
        if (escaped && point === null) {
            return { kind: "invalid", offset: index };
        }
        const code = point === null ? (source.codePointAt(index) ?? -1) : point.code;
        if (!(first ? identifierStart(code) : identifierContinue(code))) {
            if (first || escaped) {
                return { kind: "invalid", offset: index };
            }
            break;
        }
        const end = point === null ? index + (code > 0xffff ? 2 : 1) : point.end;
        if (escaped) {
            text += source.slice(rawStart, index) + String.fromCodePoint(code);
            rawStart = end;
            hasEscape = true;
        }
        index = end;
        first = false;
    }
    return first
        ? { kind: "invalid", offset: index }
        : {
              kind: "ready",
              text: text + source.slice(rawStart, index),
              end: index,
              escaped: hasEscape,
          };
}
