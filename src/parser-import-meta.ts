import { expectGrammarWord } from "./parser-grammar-boundaries.js";
import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { Expr } from "./syntax.js";

export function parseImportMeta(parser: Parser, keyword: Token, name: Token): Expr {
    if (
        parser.moduleSyntax === null ||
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

export function parseNewTarget(parser: Parser, keyword: Token, allowed: boolean): Expr {
    expectGrammarWord(parser, "target");
    if (!allowed) {
        parser.expressionFailure("new.target requires a function context", keyword.loc);
    }
    return { kind: "new-target", loc: keyword.loc };
}
