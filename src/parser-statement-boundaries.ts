import { misplacedModuleDeclaration } from "./parser-module-placement.js";
import { parseReservedAssignment } from "./parser-expression-boundaries.js";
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
    if (audit && token.kind === "dangling-decorator") {
        // Keep the reference in the audit tree for the whole-source scope check.
        parser.take();
        parser.grammarFailure("decorator without a declaration", loc, "lex.character");
        const expression = parser.expression(0);
        parser.statementTerminator();
        return { kind: "expression", loc, expression };
    }
    const misplaced = misplacedModuleDeclaration(parser, bounded);
    if (misplaced !== null) {
        return misplaced;
    }
    const assignment = bounded ? parseReservedAssignment(parser) : null;
    if (assignment !== null) {
        return assignment;
    }
    if (bounded && parser.eat("debugger")) {
        parser.statementTerminator();
        return { kind: "empty", loc };
    }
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

export function parseStatement(parser: Parser): Stmt {
    const loc = parser.current().loc;
    if (++parser.depth > 128) {
        parser.fail(
            { kind: "resource-limit", guardCode: "parse-depth", count: parser.depth, limit: 128 },
            "syntax nesting limit exceeded",
            loc,
        );
        parser.depth--;
        return { kind: "empty", loc };
    }
    const start = parser.index;
    const result = parser.statementInner();
    if (parser.index === start) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            "unsupported or unexpected syntax: " + parser.current().text,
            loc,
        );
    }
    parser.depth--;
    return result;
}
