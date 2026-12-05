// Scan after the x/u of an escape. Invalid escapes retain their exact boundary
// so rejection-only lexing can still inspect the remainder of a quoted token.
export function scanHexEscape(
    source: string,
    start: number,
    unit: string,
): { text: string | null; end: number } {
    const braced = unit === "u" && source.charAt(start) === "{";
    const count = unit === "x" ? 2 : 4;
    let end = braced ? start + 1 : start;
    let value = 0,
        digits = 0;
    while (end < source.length && (braced ? source.charAt(end) !== "}" : digits < count)) {
        const digit = hexDigitValue(source.charAt(end));
        if (digit < 0) {
            break;
        }
        end++;
        digits++;
        value = value * 16 + digit;
        if (value > 0x10ffff) {
            break;
        }
    }
    if (
        digits === 0 ||
        value > 0x10ffff ||
        (braced ? source.charAt(end) !== "}" : digits !== count)
    ) {
        return { text: null, end };
    }
    return { text: String.fromCodePoint(value), end: braced ? end + 1 : end };
}

export function scanOctalEscape(
    source: string,
    start: number,
    unit: string,
): { text: string; end: number } {
    if (unit >= "8") {
        return { text: unit, end: start };
    }
    let value = unit.charCodeAt(0) - 48;
    const limit = value < 4 ? 3 : 2;
    let end = start;
    while (end - start < limit - 1 && source.charAt(end) >= "0" && source.charAt(end) < "8") {
        value = value * 8 + source.charCodeAt(end++) - 48;
    }
    return { text: String.fromCharCode(value), end };
}

export function hexDigitValue(c: string): number {
    const code = c.charCodeAt(0);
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
