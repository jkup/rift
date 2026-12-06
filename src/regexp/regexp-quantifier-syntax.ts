import type { PatternParser } from "./regexp-pattern-syntax.js";
export type RegExpQuantifier = { min: number; max: number | null; lazy: boolean };
export function isDecimalDigit(text: string): boolean {
    return text !== "" && text >= "0" && text <= "9";
}
function decimal(parser: PatternParser): string {
    let digits = "";
    while (parser.failure === null && isDecimalDigit(parser.current())) {
        const next = parser.take();
        if (digits !== "" || next !== "0") {
            digits += next;
        }
    }
    return digits === "" ? "0" : digits;
}
function greater(left: string, right: string): boolean {
    return left.length > right.length || (left.length === right.length && left > right);
}
export function parseQuantifier(parser: PatternParser): RegExpQuantifier | null {
    const char = parser.current();
    let min = 0,
        max: number | null = null;
    if (char === "*" || char === "+" || char === "?") {
        parser.take();
        min = char === "+" ? 1 : 0;
        max = char === "?" ? 1 : null;
    } else if (char === "{") {
        const start = parser.offset;
        parser.take();
        if (!isDecimalDigit(parser.current())) {
            if (parser.unicode) {
                return parser.reject("syntax-error", "invalid quantifier");
            }
            parser.offset = start;
            return null;
        }
        const minimum = decimal(parser);
        let maximum: string | null = minimum;
        if (parser.current() === ",") {
            parser.take();
            maximum = isDecimalDigit(parser.current()) ? decimal(parser) : null;
        }
        if (parser.failure !== null) {
            return null;
        }
        // In non-Unicode patterns an incomplete brace expression is literal.
        if (parser.current() !== "}") {
            if (parser.unicode) {
                return parser.reject("syntax-error", "incomplete quantifier");
            }
            parser.offset = start;
            return null;
        }
        parser.take();
        // Compare decimal integers exactly before converting the execution bounds.
        // Huge finite bounds can round to infinity, but counted execution still
        // charges every iteration and cannot expand the compiled program.
        if (maximum !== null && greater(minimum, maximum)) {
            return parser.reject("syntax-error", "quantifier range is reversed");
        }
        min = Number(minimum);
        max = maximum === null ? null : Number(maximum);
    } else {
        return null;
    }
    const lazy = parser.current() === "?";
    if (lazy) {
        parser.take();
    }
    return { min, max, lazy };
}
