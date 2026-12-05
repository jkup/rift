import type { Parser } from "./parser.js";
import type {
    Location,
    Stmt,
    BlockStmt,
    DeclarationSite,
    CatchBindingPattern,
    TryFinallyStmt,
} from "./syntax.js";
import type { ParsedBinding } from "./script-declarations.js";
import { expectGrammarToken } from "./parser-grammar-boundaries.js";

export function parseTryStatement(parser: Parser, loc: Location): Stmt {
    const block = requiredBlock(parser);
    if (parser.at("finally")) {
        return parseFinallyClause(parser, loc, block);
    }
    if (!parser.at("catch")) {
        // Leave the following statement intact for the complete-source audit.
        expectGrammarToken(parser, "catch");
        return block;
    }
    return parseCatchClause(parser, loc, block);
}

function requiredBlock(parser: Parser): BlockStmt {
    const token = parser.current();
    if (token.kind === "eof" || parser.at("}") || parser.at("catch") || parser.at("finally")) {
        expectGrammarToken(parser, "{");
        return { kind: "block", loc: token.loc, body: [], auditEnd: token.start };
    }
    const statement = parser.statement();
    if (statement.kind === "block") {
        return statement;
    }
    parser.grammarFailure("try/catch/finally requires blocks", token.loc);
    // This wrapper has no executable authority; retain the complete statement.
    return {
        kind: "block",
        loc: token.loc,
        body: [statement],
        auditEnd: parser.token(parser.index - 1).end,
    };
}

function catchParameter(parser: Parser): DeclarationSite | CatchBindingPattern | null {
    const token = parser.current();
    if (parser.at(")") || token.kind === "number" || token.kind === "string") {
        parser.grammarFailure("expected catch binding identifier or pattern", token.loc);
        if (!parser.at(")")) {
            parser.take();
        }
        return null;
    }
    const bindings: ParsedBinding[] = [];
    const pattern = parser.bindingPattern(bindings);
    if (parser.at("=")) {
        parser.grammarFailure("catch parameters cannot have initializers", parser.current().loc);
        parser.take();
        const initializer = parser.expression(1);
        // Preserve the forbidden initializer in the parameter scope, including
        // nested functions and unsupported expressions, for rejection auditing.
        return {
            pattern: {
                kind: "array-pattern",
                loc: token.loc,
                elements: [{ pattern, initializer }],
                rest: null,
            },
            bindings: bindings.map((binding) => binding.site),
        };
    }
    if (pattern.kind === "binding") {
        return pattern.site;
    }
    if (pattern.kind !== "array-pattern" && pattern.kind !== "object-pattern") {
        throw new Error("catch binding pattern invariant");
    }
    return { pattern, bindings: bindings.map((binding) => binding.site) };
}

export function parseCatchClause(parser: Parser, loc: Location, block: BlockStmt): Stmt {
    const catchToken = parser.current();
    parser.expect("catch");
    let parameter: DeclarationSite | CatchBindingPattern | null = null;
    if (parser.eat("(")) {
        parameter = catchParameter(parser);
        expectGrammarToken(parser, ")");
    }
    const handler = requiredBlock(parser);
    return parseFinallyClause(parser, loc, {
        kind: "try-catch",
        loc,
        block,
        handler,
        parameter,
        catchLoc: catchToken.loc,
        catchStart: catchToken.start,
        catchEnd: parser.token(parser.index - 1).end,
    });
}

export function parseFinallyClause(
    parser: Parser,
    loc: Location,
    body: TryFinallyStmt["body"],
): Stmt {
    if (!parser.eat("finally")) {
        return body;
    }
    const finalizer = requiredBlock(parser);
    return { kind: "try-finally", loc, body, finalizer };
}
