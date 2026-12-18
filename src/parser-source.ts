import type { ModuleSyntax } from "./module-syntax.js";
import { unmatchedClosingBrace } from "./script-block-scope.js";
import type { Token } from "./lexer.js";
import { blockedReturnCoverage } from "./parser-audits.js";
import { lex } from "./lexer.js";
import type { ParseResult } from "./parser.js";
import type { ReturnCoverage } from "./parser-structural-types.js";
import { Parser } from "./parser.js";
import { createLexer } from "./lexer.js";
import {
    structuralParserPurpose,
    type StructuralAudit,
    type StructuralSource,
    type PrivateClassSyntaxResult,
} from "./parser-structural-types.js";
import type { DeclarationNodes } from "./script-declarations.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { SuperContext, SourceText, Diagnostic } from "./syntax.js";

function deferredSyntaxRejection(
    parser: Parser,
    source: ScriptSourceUnit,
    audit: StructuralAudit,
): Extract<StructuralSource, { kind: "blocked" }> | null {
    let diagnostic: Diagnostic;
    let ruleCode: "regexp-literal" | "private-name";
    if (parser.regexpError !== null) {
        diagnostic = parser.regexpError;
        ruleCode = "regexp-literal";
    } else if (parser.privateIssue !== null) {
        diagnostic = {
            phase: "parse",
            name: "SyntaxError",
            message: parser.privateIssue.message,
            loc: parser.privateIssue.site.loc,
        };
        ruleCode = "private-name";
    } else {
        return null;
    }
    if (audit === "grammar") {
        parser.earlyErrorCandidates.push(diagnostic.loc);
        return null;
    }
    return {
        kind: "blocked",
        goal: "Script",
        unit: source,
        rejection: { kind: "syntax-error", ruleCode },
        diagnostic,
    };
}

// One lexical/parser path for both public plans and non-emitting audit evidence.
export function parseStructuralSource(
    source: ScriptSourceUnit,
    nodes: DeclarationNodes | null,
    bounded: boolean,
    audit: StructuralAudit = "none",
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
    module: ModuleSyntax | null = null,
): StructuralSource {
    if (audit !== "none" && (!bounded || nodes !== null)) {
        throw new Error("invalid structural audit purpose");
    }
    const lexer = createLexer(
        source.text,
        module === null ? true : "module",
        audit === "separator",
        audit === "token" || audit === "grammar",
    );
    const parserSource: SourceText = { text: source.text };
    const parser = new Parser(
        lexer.result().tokens,
        parserSource,
        structuralParserPurpose(audit, bounded),
        newTargetAllowed,
        superContext,
        lexer,
        module,
    );
    parser.allowOuterPrivateNames(privateNames);
    parser.privateSyntaxEnabled = bounded;
    const parsed = parser.program();
    // Public audits retain whole-source lexical failure precedence.
    while (lexer.next().kind !== "eof") {}
    const lexical = lexer.result();
    if (lexical.error !== null) {
        if (lexical.rejection === null) {
            throw new Error("missing lexer rejection");
        }
        return {
            kind: "blocked",
            goal: "Script",
            unit: source,
            rejection: lexical.rejection,
            diagnostic: lexical.error,
        };
    }
    if (nodes !== null) {
        nodes.source = parserSource;
    }
    if (parsed.error !== null) {
        if (parsed.rejection === null) {
            throw new Error("missing parser rejection");
        }
        return {
            kind: "blocked",
            goal: "Script",
            unit: source,
            rejection: parsed.rejection,
            diagnostic: parsed.error,
        };
    }
    const last = parser.current(),
        end = source.text.length;
    if (last.kind !== "eof" || last.start !== end || last.end !== end) {
        throw new Error("declaration plan did not reach EOF");
    }
    const deferred =
        (audit === "none" ? null : unmatchedAuditBrace(source, lexical.tokens)) ??
        deferredSyntaxRejection(parser, source, audit);
    if (deferred !== null) {
        return deferred;
    }
    if (nodes !== null) {
        nodes.assignmentNameEligible = parser.assignmentNameEligible;
    }
    return {
        kind: "parsed",
        body: parsed.body,
        tokens: lexical.tokens,
        bindings: parser.bindings,
        numericCandidates: parser.numericCandidates,
        lexicalCandidates: parser.lexicalCandidates,
        returnCandidates: parser.returnCandidates,
        earlyErrorCandidates:
            audit === "grammar"
                ? [...parser.earlyErrorCandidates, ...lexical.errorCandidates]
                : [...lexical.errorCandidates, ...parser.earlyErrorCandidates],
        callTargetCandidates: parser.callTargetCandidates,
        forInInitializerCandidates: parser.forInInitializerCandidates,
        withCandidates: parser.withCandidates,
    };
}

export function parse(source: string): ParseResult {
    const result = lex(source);
    if (result.error !== null) {
        return { body: [], error: result.error, rejection: result.rejection };
    }
    const parsed = new Parser(result.tokens, { text: source }).program();
    // Preserve the ordinary parser's first error and partial body. Only this
    // rejection can request a fresh, source-only audit of the entire input.
    if (
        parsed.rejection?.kind === "unsupported-syntax" &&
        parsed.rejection.capabilityCode === "parse.return-context"
    ) {
        const coverage = auditScriptReturns(source);
        if (coverage.kind === "complete" && coverage.candidates.length > 0) {
            parsed.rejection = { kind: "syntax-error", ruleCode: "return-outside-function" };
        }
    }
    return parsed;
}
export function auditScriptReturns(source: string): ReturnCoverage {
    const result = lex(source);
    if (result.error !== null) {
        return blockedReturnCoverage(result.rejection, result.error);
    }
    const parser = new Parser(result.tokens, { text: source }, "return-audit");
    parser.program();
    if (parser.error !== null) {
        return blockedReturnCoverage(parser.rejection, parser.error);
    }
    const end = parser.current();
    // EOF comes from the lexer after trailing trivia, not the last statement span.
    if (end.kind !== "eof" || end.start !== source.length || end.end !== source.length) {
        throw new Error("return audit did not reach source EOF");
    }
    return {
        kind: "complete",
        goal: "Script",
        sourceUnits: source.length,
        consumedUnits: end.end,
        candidates: parser.returnCandidates,
    };
}

// This structural audit does not retain executable nodes or admit private execution.
export function auditPrivateClassSyntax(source: string): PrivateClassSyntaxResult {
    const lexer = createLexer(source, true);
    const parser = new Parser(
        lexer.result().tokens,
        { text: source },
        "bounded-plan",
        false,
        "none",
        lexer,
    );
    parser.privateSyntaxEnabled = true;
    const parsed = parser.program();
    while (lexer.next().kind !== "eof") {}
    const lexical = lexer.result();
    if (lexical.error !== null && lexical.rejection !== null) {
        return { kind: "blocked", diagnostic: lexical.error, rejection: lexical.rejection };
    }
    if (parsed.error !== null && parsed.rejection !== null) {
        return { kind: "blocked", diagnostic: parsed.error, rejection: parsed.rejection };
    }
    if (parser.regexpError !== null) {
        return {
            kind: "blocked",
            diagnostic: parser.regexpError,
            rejection: { kind: "syntax-error", ruleCode: "regexp-literal" },
        };
    }
    if (parser.current().kind !== "eof" || parser.current().end !== source.length) {
        throw new Error("private syntax audit did not reach EOF");
    }
    if (parser.privateIssue !== null) {
        return { kind: "invalid", issue: parser.privateIssue };
    }
    return { kind: "valid" };
}

function unmatchedAuditBrace(
    source: ScriptSourceUnit,
    tokens: readonly Token[],
): Extract<StructuralSource, { kind: "blocked" }> | null {
    const token = unmatchedClosingBrace(tokens);
    if (token === null) {
        return null;
    }
    // Recovered delimiters cannot justify a scope map for unmatched raw braces.
    // Keep the original rejection unsupported instead of reaching collector invariants.
    return {
        kind: "blocked",
        goal: "Script",
        unit: source,
        rejection: { kind: "unsupported-syntax", capabilityCode: "parse.expected-token" },
        diagnostic: {
            phase: "parse",
            name: "SyntaxError",
            message: "unmatched closing brace",
            loc: token.loc,
        },
    };
}
