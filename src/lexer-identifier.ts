import { identifierContinue, scanIdentifier } from "./identifier-scan.js";
import { scanPrivateIdentifier } from "./private-identifier.js";
import { scanHexEscape } from "./lexer-escape.js";
import { isStringWhitespace } from "./strings.js";

type IdentifierTokenScan =
    | { kind: "invalid" }
    | { kind: "ready"; text: string; end: number; escaped: boolean; invalid: boolean };

// Only the token audit can replace malformed names. A unique, impossible guest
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
        return { kind: "invalid" };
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
                if (escape.text === null && braced && source.charAt(end) === "}") {
                    end++;
                }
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
