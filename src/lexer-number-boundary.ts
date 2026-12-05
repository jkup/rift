import { identifierStart, scanIdentifier } from "./identifier-scan.js";
import { scanHexEscape } from "./lexer-escape.js";

// Rejection-only continuation of an invalid number followed by an identifier.
// Keep relational keywords as separate tokens so their operands remain audited.
export function invalidNumberEnd(source: string, start: number): number {
    const identifier = scanIdentifier(source, start);
    if (
        identifier.kind === "ready" &&
        !identifier.escaped &&
        (identifier.text === "in" || identifier.text === "instanceof")
    ) {
        return start;
    }
    let end = start;
    while (end < source.length) {
        if (source.charAt(end) === "\\" && source.charAt(end + 1) === "u") {
            const escape = scanHexEscape(source, end + 2, "u");
            if (escape.text === null) {
                break;
            }
            end = escape.end;
        } else if (
            (source.charAt(end) >= "0" && source.charAt(end) <= "9") ||
            identifierStart(source.codePointAt(end) ?? -1)
        ) {
            end += (source.codePointAt(end) ?? -1) > 0xffff ? 2 : 1;
        } else {
            break;
        }
    }
    return end;
}
