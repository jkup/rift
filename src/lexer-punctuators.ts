// Prefer the longest available token. A decimal digit after ?. starts a
// numeric literal, so the question mark must remain a conditional operator.
export function multiCharacterPunctuator(
    source: string,
    start: number,
    script: boolean,
): string | null {
    if (script && source.startsWith(">>>=", start)) {
        return ">>>=";
    }
    const three = source.slice(start, start + 3);
    if (
        three === "===" ||
        three === "!==" ||
        (script && ["**=", "<<=", ">>=", ">>>", "...", "&&=", "||=", "??="].includes(three))
    ) {
        return three;
    }
    const two = source.slice(start, start + 2);
    if (script && two === "?.") {
        const next = source.charAt(start + 2);
        return next >= "0" && next <= "9" ? null : two;
    }
    if (
        ["==", "!=", "<=", ">=", "&&", "||", "+=", "-=", "*=", "/=", "%="].includes(two) ||
        (script && ["++", "--", "**", "<<", ">>", "&=", "|=", "^=", "=>", "??"].includes(two))
    ) {
        return two;
    }
    return null;
}
