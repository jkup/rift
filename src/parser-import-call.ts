import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { Expr, ImportCallExpr } from "./syntax.js";
import { parseImportMeta } from "./parser-import-meta.js";

export function parseImportExpression(parser: Parser, keyword: Token): Expr {
    if (parser.at("(")) {
        return parseImportCall(parser, keyword);
    }
    if (parser.at(".")) {
        return parseImportMeta(parser, keyword, parser.moduleSyntax !== null);
    }
    parser.expressionFailure("import requires a call or import.meta", keyword.loc);
    return { kind: "literal", loc: keyword.loc, value: null };
}

export function parseImportCall(parser: Parser, keyword: Token): ImportCallExpr {
    if (keyword.escaped === true) {
        parser.expressionFailure("import requires an unescaped keyword", keyword.loc);
    }
    parser.expect("(");
    const specifier = parser.expression(1);
    let options: Expr | null = null;
    if (parser.eat(",") && !parser.at(")")) {
        options = parser.expression(1);
        while (parser.eat(",") && !parser.at(")") && parser.error === null) {
            parser.grammarFailure("import accepts at most two arguments", parser.current().loc);
            if (parser.error !== null) {
                break;
            }
            // Rejection-only audits retain every extra operand, so unsupported
            // syntax in an excess argument still vetoes certification.
            const extra = parser.expression(1);
            options = { kind: "binary", loc: extra.loc, op: ",", left: options, right: extra };
        }
    }
    parser.expect(")");
    return { kind: "import-call", loc: keyword.loc, specifier, options };
}
