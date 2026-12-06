import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { Expr } from "./syntax.js";

export function parseImportMeta(parser: Parser, keyword: Token, module: boolean): Expr {
    parser.expect(".");
    const name = parser.take();
    if (
        !module ||
        keyword.escaped === true ||
        name.kind !== "word" ||
        name.text !== "meta" ||
        name.escaped === true
    ) {
        parser.expressionFailure(
            "import.meta requires Module code and unescaped keywords",
            keyword.loc,
        );
    }
    return { kind: "import-meta", loc: keyword.loc };
}
