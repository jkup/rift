import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { Expr, ImportCallExpr, ImportPhase } from "./syntax.js";
import { parseImportMeta } from "./parser-import-meta.js";

export function parseImportExpression(parser: Parser, keyword: Token): Expr {
    if (parser.at("(")) {
        return parseImportCall(parser, keyword, "evaluation");
    }
    if (parser.eat(".")) {
        const name = parser.take();
        if (
            name.kind === "word" &&
            (name.text === "defer" || name.text === "source") &&
            parser.at("(")
        ) {
            if (name.escaped === true) {
                parser.expressionFailure(
                    "import." + name.text + " requires an unescaped keyword",
                    name.loc,
                );
            }
            return parseImportCall(parser, keyword, name.text);
        }
        return parseImportMeta(parser, keyword, name);
    }
    parser.expressionFailure("import requires a call or import.meta", keyword.loc);
    return { kind: "literal", loc: keyword.loc, value: null };
}

function parseImportCall(parser: Parser, keyword: Token, phase: ImportPhase): ImportCallExpr {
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
    return { kind: "import-call", phase, loc: keyword.loc, specifier, options };
}
