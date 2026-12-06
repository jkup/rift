import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";

export function methodAhead(
    parser: Parser,
    first: Token,
    generator: boolean,
    asynchronous: boolean,
    kind: "method" | "data" | "get" | "set" | "prototype",
    context: "object" | "class",
): boolean {
    const modified = generator || asynchronous || (kind !== "method" && kind !== "data");
    if (
        !parser.at("(") &&
        modified &&
        parser.current().kind === "word" &&
        parser.current().text !== "import" &&
        parser.current().text !== "export" &&
        parser.token(parser.index + 1).text === "("
    ) {
        parser.grammarFailure(
            context === "object"
                ? "expected accessor parameter list"
                : "invalid class field or unsupported static block",
            context === "object" ? first.loc : parser.current().loc,
            context === "object" ? "parse.object-key" : "parse.unexpected",
        );
        if (parser.error === null) {
            parser.take();
        }
    }
    return parser.at("(");
}

export function expectFunctionParameters(parser: Parser): void {
    // A declaration cannot name a member or several functions. These atomic
    // name segments contain no nested syntax; retain the real parameter list
    // and body so their scope and unsupported-syntax checks still run.
    while (parser.at(",") || parser.at(".")) {
        const separator = parser.current();
        const next = parser.token(parser.index + 1);
        if (next.kind !== "word" || next.text === "import" || next.text === "export") {
            break;
        }
        parser.grammarFailure("expected '(', found '" + separator.text + "'", separator.loc);
        if (parser.error !== null) {
            return;
        }
        parser.take();
        parser.take();
    }
    parser.expect("(");
}
