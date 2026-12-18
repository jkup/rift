import { identifierContinue } from "../identifier-scan.js";

export type RegExpLiteralScan =
    | {
          kind: "ready";
          pattern: string;
          flags: string;
          start: number;
          end: number;
          invalidOffset?: number;
      }
    | { kind: "syntax-error" | "unsupported"; message: string; offset: number }
    | { kind: "resource-limit"; count: number; limit: number };

function lineTerminator(unit: string): boolean {
    return unit === "\n" || unit === "\r" || unit === "\u2028" || unit === "\u2029";
}

function unterminatedLiteral(
    start: number,
    boundary: number,
    message: string,
    audit: boolean,
): RegExpLiteralScan {
    if (!audit) {
        return { kind: "syntax-error", message, offset: boundary };
    }
    // No closing slash was found. The first line terminator (or EOF) bounds
    // the rejected token; subsequent source must still be audited as code.
    return {
        kind: "ready",
        pattern: "",
        flags: "",
        start,
        end: boundary,
        invalidOffset: boundary,
    };
}

export function scanRegExpLiteral(source: string, start: number, audit = false): RegExpLiteralScan {
    if (!Number.isInteger(start) || start < 0 || source.charAt(start) !== "/") {
        throw new Error("RegExp scan requires a slash offset");
    }
    if (source.length > 100000) {
        return { kind: "resource-limit", count: source.length, limit: 100000 };
    }
    let position = start + 1,
        inClass = false;
    let invalidOffset: number | undefined;
    if (source.charAt(position) === "/" || source.charAt(position) === "*") {
        return {
            kind: "syntax-error",
            message: "comment opener is not a regular expression literal",
            offset: position,
        };
    }
    while (position < source.length) {
        const unit = source.charAt(position);
        if (lineTerminator(unit) && !audit) {
            return {
                kind: "syntax-error",
                message: "line terminator in regular expression literal",
                offset: position,
            };
        }
        if (lineTerminator(unit)) {
            invalidOffset ??= position;
        }
        if (unit === "\\") {
            position++;
            if (position === source.length || (!audit && lineTerminator(source.charAt(position)))) {
                return unterminatedLiteral(
                    start,
                    invalidOffset ?? position,
                    "unterminated regular expression escape",
                    audit,
                );
            }
            if (lineTerminator(source.charAt(position))) {
                invalidOffset ??= position;
            }
            position++;
            continue;
        }
        if (unit === "/" && !inClass) {
            const bodyEnd = position++;
            const flagsStart = position;
            while (position < source.length) {
                const code = source.codePointAt(position) ?? 0;
                if (!identifierContinue(code)) {
                    break;
                }
                position += code > 0xffff ? 2 : 1;
            }
            return {
                kind: "ready",
                pattern: source.slice(start + 1, bodyEnd),
                flags: source.slice(flagsStart, position),
                start,
                end: position,
                ...(invalidOffset === undefined ? {} : { invalidOffset }),
            };
        }
        if (unit === "[") {
            inClass = true;
        } else if (unit === "]") {
            inClass = false;
        }
        position++;
    }
    return unterminatedLiteral(
        start,
        invalidOffset ?? position,
        "unterminated regular expression literal",
        audit,
    );
}
