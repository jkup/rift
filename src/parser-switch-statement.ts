import type { Parser } from "./parser.js";
import type { Location, Stmt, Expr, SwitchClause } from "./syntax.js";
import { containsResourceDeclaration } from "./parser-resources.js";
import {
    expectGrammarToken,
    parseStatementCondition,
    parseRequiredOperand,
} from "./parser-grammar-boundaries.js";

export function parseSwitchStatement(parser: Parser, loc: Location): Stmt {
    const discriminant = parseStatementCondition(parser);
    const brace = parser.current();
    const braced = parser.at("{");
    expectGrammarToken(parser, "{");
    const clauses: SwitchClause[] = [],
        body: Stmt[] = [];
    let hasDefault = false;
    parser.switches++;
    while (braced && parser.error === null && parser.current().kind !== "eof" && !parser.at("}")) {
        const keyword = parser.current();
        let test: Expr | null = null;
        let clause = true;
        if (parser.eat("case")) {
            test = parseRequiredOperand(parser);
        } else if (parser.eat("default")) {
            if (hasDefault) {
                parser.controlFailure(
                    "expected case or unique default",
                    keyword.loc,
                    "parse.expected-token",
                );
            }
            hasDefault = true;
        } else {
            parser.grammarFailure("expected case or unique default", keyword.loc);
            clause = false;
        }
        if (clause) {
            expectGrammarToken(parser, ":");
        }
        const statements: Stmt[] = [];
        while (
            parser.error === null &&
            parser.current().kind !== "eof" &&
            !parser.at("case") &&
            !parser.at("default") &&
            !parser.at("}")
        ) {
            const statement = parser.statement();
            if (containsResourceDeclaration(statement)) {
                parser.grammarFailure(
                    "resource declarations require a block in switch clauses",
                    statement.loc,
                );
            }
            statements.push(statement);
            body.push(statement);
        }
        clauses.push({
            loc: keyword.loc,
            start: keyword.start,
            end: parser.token(parser.index - 1).end,
            test,
            body: statements,
        });
    }
    parser.switches--;
    if (braced) {
        expectGrammarToken(parser, "}");
    }
    return {
        kind: "switch",
        loc,
        discriminant,
        caseBlock: {
            loc: brace.loc,
            start: brace.start,
            end: parser.token(parser.index - 1).end,
            clauses,
            body,
        },
    };
}
