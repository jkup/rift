import type { ReturnCoverage } from "./parser-structural-types.js";
import type { Rejection } from "./outcomes.js";
import type { Diagnostic } from "./syntax.js";
import { parseStructuralSource } from "./parser.js";
import type { SuperContext } from "./syntax.js";
import {
    collectNumericSeparatorAudit,
    collectBlockFunctionAudit,
    collectStrictParameterAudit,
    collectNumericAssignmentAudit,
    collectLexicalStatementAudit,
    type NumericSeparatorAudit,
    type BlockFunctionAudit,
    type StrictParameterAudit,
    type NumericAssignmentAudit,
    type LexicalStatementAudit,
} from "./script-declarations.js";

export function auditBoundedScriptNumericSeparators(
    source: string,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): NumericSeparatorAudit {
    const unit = { id: "", text: source };
    const parsed = parseStructuralSource(
        unit,
        null,
        true,
        "separator",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (parsed.kind === "blocked") {
        return {
            kind: "blocked",
            reason: "grammar-or-resource",
            diagnostic: parsed.diagnostic,
            rejection: parsed.rejection,
        };
    }
    return collectNumericSeparatorAudit(
        unit,
        parsed.body,
        parsed.tokens,
        parsed.bindings,
        inheritedStrict,
    );
}

export function auditBoundedScriptBlockFunctions(source: string): BlockFunctionAudit {
    const unit = { id: "", text: source };
    const parsed = parseStructuralSource(unit, null, true);
    if (parsed.kind === "blocked") {
        return {
            kind: "blocked",
            reason: "grammar-or-resource",
            diagnostic: parsed.diagnostic,
            rejection: parsed.rejection,
        };
    }
    return collectBlockFunctionAudit(unit, parsed.body, parsed.tokens, parsed.bindings);
}
export function auditBoundedScriptStrictParameters(source: string): StrictParameterAudit {
    const unit = { id: "", text: source };
    const parsed = parseStructuralSource(unit, null, true, "parameter");
    if (parsed.kind === "blocked") {
        return {
            kind: "blocked",
            reason: "grammar-or-resource",
            diagnostic: parsed.diagnostic,
            rejection: parsed.rejection,
        };
    }
    return collectStrictParameterAudit(unit, parsed.body, parsed.tokens, parsed.bindings);
}
export function auditBoundedScriptNumericAssignments(
    source: string,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): NumericAssignmentAudit {
    const unit = { id: "", text: source };
    const parsed = parseStructuralSource(
        unit,
        null,
        true,
        "numeric",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (parsed.kind === "blocked") {
        return {
            kind: "blocked",
            reason: "grammar-or-resource",
            diagnostic: parsed.diagnostic,
            rejection: parsed.rejection,
        };
    }
    return collectNumericAssignmentAudit(
        unit,
        parsed.body,
        parsed.tokens,
        parsed.bindings,
        parsed.numericCandidates,
        inheritedStrict,
    );
}

export function auditBoundedScriptLexicalStatements(
    source: string,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): LexicalStatementAudit {
    const unit = { id: "", text: source };
    const parsed = parseStructuralSource(
        unit,
        null,
        true,
        "lexical",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (parsed.kind === "blocked") {
        return {
            kind: "blocked",
            reason: "grammar-or-resource",
            diagnostic: parsed.diagnostic,
            rejection: parsed.rejection,
        };
    }
    return collectLexicalStatementAudit(
        unit,
        parsed.body,
        parsed.tokens,
        parsed.bindings,
        parsed.lexicalCandidates,
        inheritedStrict,
    );
}

export function blockedReturnCoverage(
    rejection: Rejection | null,
    error: Diagnostic | null,
): ReturnCoverage {
    if (error === null || rejection === null || rejection.kind === "syntax-error") {
        throw new Error("invalid return audit rejection");
    }
    return { kind: "blocked", goal: "Script", rejection, loc: error.loc };
}
