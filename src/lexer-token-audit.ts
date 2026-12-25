import { scanIdentifier } from "./identifier-scan.js";
import { isStringWhitespace } from "./strings.js";
import { commentEnd } from "./lexer-comments.js";
import type { SyntaxCapability } from "./outcomes.js";

// These scanners know the complete token boundary even when its contents are invalid.
// Only rejection auditing may continue through them; no recovered token is executable.
export function recoverableTokenError(code: SyntaxCapability): boolean {
    return [
        "lex.numeric-literal",
        "lex.string-escape",
        "lex.indeterminate-string-end",
        "lex.indeterminate-string-newline",
        "lex.indeterminate-comment",
        "lex.regexp-literal",
    ].includes(code);
}

function skipTrivia(source: string, start: number): number {
    let index = start;
    while (index < source.length) {
        if (isStringWhitespace(source.charCodeAt(index))) {
            index++;
            continue;
        }
        const end = commentEnd(source, index, false, true);
        if (end <= index) {
            break;
        }
        index = end;
    }
    return index;
}

// An identifier or dotted reference followed by a hard boundary cannot decorate
// a class or element. A newline alone is insufficient. Leave all other uses of
// @ unsupported, including a bare marker and valid proposal syntax.
export function danglingDecoratorReference(source: string, start: number): boolean {
    let index = start;
    do {
        const name = scanIdentifier(source, skipTrivia(source, index + 1));
        if (name.kind !== "ready") {
            return false;
        }
        index = skipTrivia(source, name.end);
    } while (source.charAt(index) === ".");
    return index === source.length || source.charAt(index) === ";" || source.charAt(index) === "}";
}
