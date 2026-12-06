import type { Parser, ParseResult } from "./parser.js";
import type { ObjectCover } from "./parser-structural-types.js";
import type { PrivateSyntaxScope } from "./private-syntax.js";
import type { Expr, Stmt } from "./syntax.js";
import { containsResourceDeclaration } from "./parser-resources.js";
import { admitSuspendingStatements } from "./parser-suspension.js";

export function finishProgram(
    parser: Parser,
    body: Stmt[],
    covers: Map<Expr, ObjectCover>,
    privateScopes: PrivateSyntaxScope[],
    module: boolean,
): ParseResult {
    if (module) {
        admitSuspendingStatements(body);
    }
    if (!module) {
        for (const statement of body) {
            if (containsResourceDeclaration(statement)) {
                parser.grammarFailure("resource declarations require a local scope", statement.loc);
            }
        }
    }
    for (const cover of covers.values()) {
        if (cover.unsupported !== null) {
            parser.expressionFailure(
                cover.unsupported.message,
                cover.unsupported.loc,
                cover.unsupported.reason,
            );
        }
    }
    if (parser.privateSyntaxEnabled && parser.error === null) {
        for (const scope of privateScopes) {
            const issue = scope.validate();
            if (
                issue !== null &&
                (parser.privateIssue === null || issue.site.start < parser.privateIssue.site.start)
            ) {
                parser.privateIssue = issue;
            }
        }
    }
    return { body, error: parser.error, rejection: parser.rejection };
}
