import type { Parser } from "./parser.js";
import type { Stmt, BlockStmt } from "./syntax.js";
import { parseCatchClause, parseFinallyClause } from "./parser-try-statement.js";

export function parseStatementBoundary(
    parser: Parser,
    bounded: boolean,
    audit: boolean,
): Stmt | null {
    const token = parser.current();
    const loc = token.loc;
    if (parser.eat(";")) {
        return { kind: "empty", loc };
    }
    if (parser.eat("{")) {
        const body = parser.list(true, []);
        return audit
            ? { kind: "block", loc, body, auditEnd: parser.token(parser.index - 1).end }
            : { kind: "block", loc, body };
    }
    if (bounded && parser.eat("else")) {
        parser.grammarFailure("unsupported or unexpected syntax: else", loc, "parse.unexpected");
        return parser.branch("if-alternate");
    }
    if (bounded && (parser.at("catch") || parser.at("finally"))) {
        parser.grammarFailure(
            "unsupported or unexpected syntax: " + token.text,
            loc,
            "parse.unexpected",
        );
        const block: BlockStmt = { kind: "block", loc, body: [], auditEnd: token.start };
        return token.text === "catch"
            ? parseCatchClause(parser, loc, block)
            : parseFinallyClause(parser, loc, block);
    }
    return null;
}
