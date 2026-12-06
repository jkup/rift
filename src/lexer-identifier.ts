import type { Token } from "./lexer.js";
import type { Location } from "./syntax.js";
import { identifierContinue, identifierStart, scanIdentifier } from "./identifier-scan.js";
import { scanPrivateIdentifier } from "./private-identifier.js";
import { hexDigitValue, scanHexEscape } from "./lexer-escape.js";
import { isStringWhitespace } from "./strings.js";

type IdentifierTokenScan =
    | { kind: "invalid" }
    | { kind: "ready"; text: string; end: number; escaped: boolean; invalid: boolean };

export function identifierTokenStart(source: string, start: number, audit: boolean): boolean {
    const unit = source.charAt(start);
    return (
        unit === "#" ||
        unit === "\\" ||
        identifierStart(source.codePointAt(start) ?? -1) ||
        (audit && unit.charCodeAt(0) > 127)
    );
}

// Only rejection audits can replace malformed names. A unique, impossible guest
// name prevents a repaired binding from colliding with a valid declaration.
export function scanIdentifierToken(
    source: string,
    start: number,
    privateName: boolean,
    audit: boolean,
): IdentifierTokenScan {
    if (privateName) {
        const scanned = scanPrivateIdentifier(source, start);
        if (scanned.kind === "ready") {
            return { ...scanned, escaped: false, invalid: false };
        }
    } else {
        const scanned = scanIdentifier(source, start);
        if (scanned.kind === "ready") {
            return { ...scanned, invalid: false };
        }
    }
    if (!audit) {
        return { kind: "invalid" };
    }
    let nameStart = privateName ? start + 1 : start;
    if (privateName) {
        while (isStringWhitespace(source.charCodeAt(nameStart))) {
            nameStart++;
        }
        const spaced = scanIdentifier(source, nameStart);
        if (spaced.kind === "ready") {
            return {
                kind: "ready",
                text: "#" + spaced.text,
                end: spaced.end,
                escaped: false,
                invalid: true,
            };
        }
    }
    const end = invalidIdentifierEnd(source, nameStart);
    if (end === nameStart) {
        return privateName
            ? { kind: "ready", text: "#\0" + start, end: start + 1, escaped: true, invalid: true }
            : { kind: "invalid" };
    }
    return {
        kind: "ready",
        text: (privateName ? "#" : "") + "\0" + start,
        end,
        escaped: true,
        invalid: true,
    };
}

function invalidIdentifierEnd(source: string, start: number): number {
    let end = start;
    while (end < source.length) {
        const code = source.codePointAt(end) ?? -1;
        if (source.charAt(end) === "\\") {
            if (source.charAt(end + 1) === "u") {
                const braced = source.charAt(end + 2) === "{";
                const escape = scanHexEscape(source, end + 2, "u");
                end = escape.end;
                end = escape.text === null && braced ? invalidBracedEscapeEnd(source, end) : end;
            } else {
                end++;
            }
        } else if (
            identifierContinue(code) ||
            (end === start && code > 127 && !isStringWhitespace(code))
        ) {
            end += code > 0xffff ? 2 : 1;
        } else {
            break;
        }
    }
    return end;
}

function invalidBracedEscapeEnd(source: string, start: number): number {
    let end = start;
    while (hexDigitValue(source.charAt(end)) >= 0 || source.charAt(end) === "_") {
        end++;
    }
    return source.charAt(end) === "}" ? end + 1 : end;
}

export function identifierLexeme(
    source: string,
    start: number,
    loc: Location,
    privateName: boolean,
    audit: boolean,
): { token: Token | null; end: number; invalid: boolean } | null {
    // A misplaced hashbang marker is never a comment. Only discard the two
    // invalid marker characters during auditing; its entire tail remains syntax.
    if (audit && start !== 0 && source.startsWith("#!", start)) {
        return { token: null, end: start + 2, invalid: true };
    }
    const scanned = scanIdentifierToken(source, start, privateName, audit);
    if (scanned.kind === "invalid") {
        return null;
    }
    const token: Token = {
        kind: privateName ? "private-identifier" : "word",
        text: scanned.text,
        escaped: scanned.escaped,
        invalidIdentifier: scanned.invalid,
        loc,
        start,
        end: scanned.end,
    };
    return { token, end: scanned.end, invalid: scanned.invalid };
}
