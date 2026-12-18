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
