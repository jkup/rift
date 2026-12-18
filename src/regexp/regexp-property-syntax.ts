import { propertyIndex } from "../unicode/unicode-properties.js";
import { stringPropertyIndex } from "../unicode/unicode-string-properties.js";
import type { RegExpAtom } from "./regexp-pattern-types.js";
import type { PatternParser } from "./regexp-pattern-syntax.js";

export function parsePropertyEscape(parser: PatternParser, inverted: boolean): RegExpAtom | null {
    if (parser.current() !== "{") {
        return parser.reject("syntax-error", "invalid Unicode property escape");
    }
    parser.take();
    const start = parser.offset;
    while (
        parser.failure === null &&
        parser.offset < parser.source.length &&
        parser.current() !== "}"
    ) {
        parser.take();
    }
    if (parser.failure !== null) {
        return null;
    }
    if (parser.current() !== "}") {
        return parser.reject("syntax-error", "unterminated Unicode property escape");
    }
    const name = parser.source.slice(start, parser.offset);
    parser.take();
    if (parser.failure !== null) {
        return null;
    }
    const strings = stringPropertyIndex(name);
    if (strings >= 0 && parser.unicodeSets && !inverted) {
        return {
            kind: "class-set",
            set: { kind: "string-property", index: strings },
            mayContainStrings: true,
        };
    }
    const index = propertyIndex(name);
    if (index < 0) {
        return parser.reject("syntax-error", "invalid Unicode property name or value");
    }
    return { kind: "class", inverted: false, parts: [{ kind: "property", index, inverted }] };
}
