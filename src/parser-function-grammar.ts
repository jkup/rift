import type { Parser } from "./parser.js";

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
