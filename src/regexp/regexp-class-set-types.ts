import type { RegExpClassPart } from "./regexp-pattern-types.js";

export type RegExpClassSet =
    | { kind: "class"; parts: RegExpClassPart[]; inverted: boolean }
    | { kind: "strings"; values: string[] }
    | { kind: "string-property"; index: number }
    | { kind: "union" | "intersection" | "subtraction"; operands: RegExpClassSet[] }
    | { kind: "complement"; operand: RegExpClassSet };
