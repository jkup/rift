import type { Token } from "./lexer.js";
import type { Location } from "./syntax.js";

export type StrictLegacyLiteral = { kind: "number" | "escape"; loc: Location };

export function firstStrictLegacyLiteral(
    token: Token,
    strict: boolean,
    first: StrictLegacyLiteral | null,
): StrictLegacyLiteral | null {
    const legacyNumber = token.kind === "number" && token.legacyNumeric === true;
    const legacyEscape = token.kind === "string" && token.legacyEscape === true;
    if (!(legacyNumber || legacyEscape) || !strict) {
        return first;
    }
    if (
        first !== null &&
        (token.loc.line > first.loc.line ||
            (token.loc.line === first.loc.line && token.loc.column >= first.loc.column))
    ) {
        return first;
    }
    return { kind: legacyNumber ? "number" : "escape", loc: token.loc };
}
