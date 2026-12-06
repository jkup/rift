import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { Expr, ImportCallExpr } from "./syntax.js";

export function parseImportCall(parser: Parser, keyword: Token): ImportCallExpr {
    if (keyword.escaped === true) {
        parser.expressionFailure("import requires an unescaped keyword", keyword.loc);
    }
    parser.expect("(");
    const specifier = parser.expression(1);
    let options: Expr | null = null;
    if (parser.eat(",") && !parser.at(")")) {
        options = parser.expression(1);
        parser.eat(",");
    }
    parser.expect(")");
    return { kind: "import-call", loc: keyword.loc, specifier, options };
}
