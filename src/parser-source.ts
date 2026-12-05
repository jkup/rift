import { Parser } from "./parser.js";
import { createLexer } from "./lexer.js";
import {
    structuralParserPurpose,
    type StructuralAudit,
    type StructuralSource,
} from "./parser-structural-types.js";
import type { DeclarationNodes } from "./script-declarations.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { SuperContext, SourceText } from "./syntax.js";

// One lexical/parser path for both public plans and non-emitting audit evidence.
export function parseStructuralSource(
    source: ScriptSourceUnit,
    nodes: DeclarationNodes | null,
    bounded: boolean,
    audit: StructuralAudit = "none",
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): StructuralSource {
    if (audit !== "none" && (!bounded || nodes !== null)) {
        throw new Error("invalid structural audit purpose");
    }
    const separatorAudit = audit === "separator";
    const lexer = createLexer(source.text, true, separatorAudit);
    const parserSource: SourceText = { text: source.text };
    const parser = new Parser(
        lexer.result().tokens,
        parserSource,
        structuralParserPurpose(audit, bounded),
        newTargetAllowed,
        superContext,
        lexer,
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
    if (
        parser.current().kind !== "eof" ||
        parser.current().start !== source.text.length ||
        parser.current().end !== source.text.length
    ) {
        throw new Error("declaration plan did not reach EOF");
    }
    if (parser.regexpError !== null) {
        return {
            kind: "blocked",
            goal: "Script",
            unit: source,
            rejection: { kind: "syntax-error", ruleCode: "regexp-literal" },
            diagnostic: parser.regexpError,
        };
    }
    if (parser.privateIssue !== null) {
        return {
            kind: "blocked",
            goal: "Script",
            unit: source,
            rejection: { kind: "syntax-error", ruleCode: "private-name" },
            diagnostic: {
                phase: "parse",
                name: "SyntaxError",
                message: parser.privateIssue.message,
                loc: parser.privateIssue.site.loc,
            },
        };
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
        earlyErrorCandidates: parser.earlyErrorCandidates,
        callTargetCandidates: parser.callTargetCandidates,
    };
}
