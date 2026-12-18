import type { RegExpAtom } from "./regexp-pattern-types.js";
import type { RegExpClassSet } from "./regexp-class-set-types.js";

// Keep the concrete parser reference: ScriptC record projections copy mutable state.
import type { PatternParser as ClassSetParser } from "./regexp-pattern-syntax.js";

type SetOperand = {
    set: RegExpClassSet;
    mayContainStrings: boolean;
    character: number | null;
    range: boolean;
};
const syntaxCharacters = "()[]{}/-\\|";
const reservedPunctuators = "&-!#%,:;<=>@\x60~";
const doubledPunctuators = "&!#$%*+,.:;<=>?@^\x60~";

function character(parser: ClassSetParser): RegExpAtom | null {
    const char = parser.current();
    if (char === "\\") {
        parser.take();
        const escaped = parser.current();
        if (escaped !== "" && reservedPunctuators.includes(escaped)) {
            parser.take();
            return parser.failure === null
                ? { kind: "character", value: escaped.charCodeAt(0) }
                : null;
        }
        return parser.escape(true);
    }
    if (
        char === "" ||
        syntaxCharacters.includes(char) ||
        (doubledPunctuators.includes(char) && parser.source.charAt(parser.offset + 1) === char)
    ) {
        return parser.reject("syntax-error", "invalid Unicode set character");
    }
    parser.take();
    const value = parser.rawCodePoint(char.charCodeAt(0));
    return parser.failure === null ? { kind: "character", value } : null;
}

function strings(parser: ClassSetParser): SetOperand | null {
    parser.take(); // Backslash and q were checked by operand.
    parser.take();
    if (parser.current() !== "{") {
        return parser.reject("syntax-error", "invalid Unicode string disjunction");
    }
    parser.take();
    const values: string[] = [];
    let value = "",
        length = 0,
        mayContainStrings = false;
    while (parser.failure === null) {
        if (parser.current() === "}" || parser.current() === "|") {
            mayContainStrings = mayContainStrings || length !== 1;
            values.push(value);
            value = "";
            length = 0;
            if (parser.take() === "}") {
                return {
                    set: { kind: "strings", values },
                    mayContainStrings,
                    character: null,
                    range: false,
                };
            }
            continue;
        }
        const next = character(parser);
        if (next === null) {
            return null;
        }
        if (next.kind !== "character") {
            return parser.reject("syntax-error", "Unicode string disjunction requires characters");
        }
        value += String.fromCodePoint(next.value);
        length++;
    }
    return null;
}

function operand(parser: ClassSetParser): SetOperand | null {
    if (parser.current() === "[") {
        parser.take();
        const nested = parseClassSet(parser);
        return nested === null
            ? null
            : {
                  set: nested.set,
                  mayContainStrings: nested.mayContainStrings,
                  character: null,
                  range: false,
              };
    }
    if (parser.current() === "\\" && parser.source.charAt(parser.offset + 1) === "q") {
        return strings(parser);
    }
    const atom = character(parser);
    if (atom === null) {
        return null;
    }
    if (atom.kind === "character") {
        return {
            set: {
                kind: "class",
                parts: [{ kind: "range", from: atom.value, to: atom.value }],
                inverted: false,
            },
            mayContainStrings: false,
            character: atom.value,
            range: false,
        };
    }
    if (atom.kind === "class") {
        return { set: atom, mayContainStrings: false, character: null, range: false };
    }
    if (atom.kind === "class-set") {
        return {
            set: atom.set,
            mayContainStrings: atom.mayContainStrings,
            character: null,
            range: false,
        };
    }
    return parser.reject("syntax-error", "invalid Unicode set operand");
}

function unionOperand(parser: ClassSetParser): SetOperand | null {
    const first = operand(parser);
    if (
        first === null ||
        parser.current() !== "-" ||
        parser.source.charAt(parser.offset + 1) === "-"
    ) {
        return first;
    }
    parser.take();
    const last = character(parser);
    if (last === null) {
        return null;
    }
    if (first.character === null || last.kind !== "character" || first.character > last.value) {
        return parser.reject("syntax-error", "invalid Unicode set range");
    }
    return {
        set: {
            kind: "class",
            parts: [{ kind: "range", from: first.character, to: last.value }],
            inverted: false,
        },
        mayContainStrings: false,
        character: null,
        range: true,
    };
}

function operation(parser: ClassSetParser): string {
    const next = parser.source.slice(parser.offset, parser.offset + 2);
    return next === "&&" || next === "--" ? next : "";
}

function contents(parser: ClassSetParser): SetOperand | null {
    if (parser.current() === "]") {
        return {
            set: { kind: "union", operands: [] },
            mayContainStrings: false,
            character: null,
            range: false,
        };
    }
    const first = unionOperand(parser);
    if (first === null) {
        return null;
    }
    const operator = operation(parser);
    if (operator !== "" && first.range) {
        return parser.reject(
            "syntax-error",
            "Unicode set ranges cannot be intersected or subtracted directly",
        );
    }
    const operands = [first.set];
    let mayContainStrings = first.mayContainStrings;
    while (parser.failure === null && parser.current() !== "]") {
        if (operator !== "") {
            if (operation(parser) !== operator) {
                return parser.reject("syntax-error", "mixed Unicode set operators");
            }
            parser.take();
            parser.take();
            if (operator === "&&" && parser.current() === "&") {
                return parser.reject("syntax-error", "invalid Unicode set intersection");
            }
        }
        const next = operator === "" ? unionOperand(parser) : operand(parser);
        if (next === null) {
            return null;
        }
        operands.push(next.set);
        if (operator === "&&") {
            mayContainStrings = mayContainStrings && next.mayContainStrings;
        } else if (operator === "") {
            mayContainStrings = mayContainStrings || next.mayContainStrings;
        }
    }
    let kind: "union" | "intersection" | "subtraction" = "union";
    if (operator === "&&") {
        kind = "intersection";
    } else if (operator === "--") {
        kind = "subtraction";
    }
    return { set: { kind, operands }, mayContainStrings, character: null, range: false };
}

function body(parser: ClassSetParser): Extract<RegExpAtom, { kind: "class-set" }> | null {
    const inverted = parser.current() === "^";
    if (inverted) {
        parser.take();
    }
    const result = contents(parser);
    if (result === null || parser.failure !== null) {
        return null;
    }
    if (parser.current() !== "]") {
        return parser.reject("syntax-error", "unterminated Unicode set");
    }
    parser.take();
    if (inverted && result.mayContainStrings) {
        return parser.reject("syntax-error", "cannot negate a Unicode set containing strings");
    }
    return parser.failure === null
        ? {
              kind: "class-set",
              set: inverted ? { kind: "complement", operand: result.set } : result.set,
              mayContainStrings: result.mayContainStrings,
          }
        : null;
}

export function parseClassSet(
    parser: ClassSetParser,
): Extract<RegExpAtom, { kind: "class-set" }> | null {
    if (++parser.depth > 128) {
        parser.failure = { kind: "depth-limit", count: parser.depth, limit: 128 };
        return null;
    }
    const result = body(parser);
    parser.depth--;
    return result;
}
