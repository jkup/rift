import { certifyGrammarSyntax } from "./parser-grammar-audit.js";
import { certifyControlFlow } from "./parser-control-audit.js";
import { certifyStatementPlacement } from "./parser-statement-audit.js";
import { certifyExpressionSyntax } from "./parser-expression-audit.js";
import { certifyPatternSyntax } from "./parser-pattern-audit.js";
import { certifyTokenSyntax } from "./parser-token-audit.js";
import { certifyFormalParameters } from "./parser-formal-audit.js";
import {
    parseStructuralSource,
    parseStructuralPlan,
    auditBoundedScriptNumericSeparators,
    auditBoundedScriptLexicalStatements,
    auditBoundedScriptNumericAssignments,
} from "./parser.js";
import { collectBoundedScriptParameterRejection } from "./script-declarations.js";
import { certifyAssignmentTarget } from "./parser-assignment-audit.js";
import { certifyClassDefinition } from "./parser-class-audit.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { SuperContext } from "./syntax.js";
import type { DeclarationNodes, DeclarationPlanResult } from "./script-declarations.js";

// Preparation alone may certify bounded rules after full-source parsing.
export function parseBoundedScriptPreparation(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): DeclarationPlanResult {
    const original = prepareBeforeFormalAudit(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    const formal = certifyFormalParameters(
        original,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    const control = certifyControlFlow(
        formal,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    const statement = certifyStatementPlacement(
        control,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    const expression = certifyExpressionSyntax(
        statement,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    const pattern = certifyPatternSyntax(
        expression,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    const token = certifyTokenSyntax(
        pattern,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    return certifyGrammarSyntax(
        token,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
}

function prepareBeforeFormalAudit(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): DeclarationPlanResult {
    const original = prepareBeforeAssignmentAudit(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind === "blocked" &&
        original.rejection.kind === "unsupported-syntax" &&
        (original.rejection.capabilityCode === "parse.unexpected" ||
            original.rejection.capabilityCode === "parse.object-key")
    ) {
        const audit = parseStructuralSource(
            unit,
            null,
            true,
            "reference",
            newTargetAllowed,
            superContext,
            privateNames,
        );
        if (audit.kind === "blocked") {
            return certifyClassDefinition(
                original,
                inheritedStrict,
                newTargetAllowed,
                superContext,
                privateNames,
            );
        }
        const first = audit.earlyErrorCandidates[0];
        // Only resume the original rejected reference, never an unrelated parser
        // failure. The fresh audit must also cover every token and scope.
        if (
            first === undefined ||
            first.line !== original.diagnostic.loc.line ||
            first.column !== original.diagnostic.loc.column
        ) {
            return certifyClassDefinition(
                original,
                inheritedStrict,
                newTargetAllowed,
                superContext,
                privateNames,
            );
        }
        return certifyAssignmentTarget(original, audit, inheritedStrict, true);
    }
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        (original.rejection.capabilityCode !== "parse.assignment-target" &&
            original.rejection.capabilityCode !== "parse.binding-identifier")
    ) {
        return original;
    }
    const binding = original.rejection.capabilityCode === "parse.binding-identifier";
    const audit = parseStructuralSource(
        unit,
        null,
        true,
        binding ? "binding" : "assignment",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (audit.kind === "blocked" || audit.earlyErrorCandidates.length === 0) {
        return original;
    }
    return certifyAssignmentTarget(original, audit, inheritedStrict, binding);
}

function prepareBeforeAssignmentAudit(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): DeclarationPlanResult {
    const original = prepareBeforeAsyncStatementAudit(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        original.rejection.capabilityCode !== "parse.declaration-statement"
    ) {
        return original;
    }
    const audit = parseStructuralSource(
        original.unit,
        null,
        true,
        "async-statement",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (audit.kind === "blocked") {
        return original;
    }
    const first = audit.earlyErrorCandidates[0];
    if (
        first === undefined ||
        first.line !== original.diagnostic.loc.line ||
        first.column !== original.diagnostic.loc.column
    ) {
        return original;
    }
    return {
        kind: "blocked",
        goal: "Script",
        unit: original.unit,
        rejection: { kind: "syntax-error", ruleCode: "async-function-statement" },
        diagnostic: original.diagnostic,
    };
}
function prepareBeforeAsyncStatementAudit(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    const original = prepareBeforeReturnAudit(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        original.rejection.capabilityCode !== "parse.return-context"
    ) {
        return original;
    }
    const audit = parseStructuralSource(
        original.unit,
        null,
        true,
        "return",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (audit.kind === "blocked") {
        return original;
    }
    const first = audit.returnCandidates[0];
    if (
        first === undefined ||
        first.loc.line !== original.diagnostic.loc.line ||
        first.loc.column !== original.diagnostic.loc.column
    ) {
        return original;
    }
    return {
        kind: "blocked",
        goal: "Script",
        unit: original.unit,
        rejection: { kind: "syntax-error", ruleCode: "return-outside-function" },
        diagnostic: original.diagnostic,
    };
}
function prepareBeforeReturnAudit(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    const original = prepareBeforeNumericSeparators(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        (original.rejection.capabilityCode !== "lex.numeric-literal" &&
            original.rejection.capabilityCode !== "lex.leading-zero")
    ) {
        return original;
    }
    const audit = auditBoundedScriptNumericSeparators(
        original.unit.text,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (audit.kind !== "eligible") {
        return original;
    }
    const first = audit.candidates[0];
    if (first === undefined) {
        throw new Error("eligible separator audit requires candidate");
    }
    return {
        kind: "blocked",
        goal: "Script",
        unit: original.unit,
        rejection: { kind: "syntax-error", ruleCode: "numeric-separator" },
        diagnostic: {
            phase: "parse",
            name: "SyntaxError",
            message: "invalid numeric separator",
            loc: { line: first.loc.line, column: first.loc.column },
        },
    };
}
function prepareBeforeNumericSeparators(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    const original = parseBoundedScriptPreparationBeforeLexicalAudit(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        original.rejection.capabilityCode !== "parse.declaration-statement"
    ) {
        return original;
    }
    const audit = auditBoundedScriptLexicalStatements(
        original.unit.text,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (audit.kind !== "eligible") {
        return original;
    }
    const first = audit.candidates[0];
    if (first === undefined) {
        throw new Error("eligible lexical audit requires candidate");
    }
    return {
        kind: "blocked",
        goal: "Script",
        unit: original.unit,
        rejection: { kind: "syntax-error", ruleCode: "lexical-declaration-statement" },
        diagnostic: {
            phase: "parse",
            name: "SyntaxError",
            message: "lexical declaration is not allowed in Statement position",
            loc: { line: first.keyword.loc.line, column: first.keyword.loc.column },
        },
    };
}
// Preserve D6 dispatch, its original rejection and retained nodes before retry.
function parseBoundedScriptPreparationBeforeLexicalAudit(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    const original = parseBoundedScriptPreparationBeforeNumericAudit(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        original.rejection.capabilityCode !== "parse.assignment-target"
    ) {
        return original;
    }
    const audit = auditBoundedScriptNumericAssignments(
        original.unit.text,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (audit.kind !== "eligible") {
        return original;
    }
    const first = audit.candidates[0];
    if (first === undefined) {
        throw new Error("eligible numeric audit requires candidate");
    }
    return {
        kind: "blocked",
        goal: "Script",
        unit: original.unit,
        rejection: { kind: "syntax-error", ruleCode: "assignment-target" },
        diagnostic: {
            phase: "parse",
            name: "SyntaxError",
            message: "invalid numeric assignment target",
            loc: { line: first.target.loc.line, column: first.target.loc.column },
        },
    };
}
// Preserve D4 dispatch, its original rejection and retained nodes before retry.
function parseBoundedScriptPreparationBeforeNumericAudit(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    const original = parseStructuralPlan(
        unit,
        nodes,
        true,
        true,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        original.rejection.capabilityCode !== "parse.duplicate-parameter"
    ) {
        return original;
    }
    // A failed duplicate-formal parse only permits a fresh rejection-only audit.
    // Its retained nodes remain untouched; the continuation cannot produce a plan.
    const source = { id: unit.id, text: unit.text };
    const parsed = parseStructuralSource(
        source,
        null,
        true,
        "parameter",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (parsed.kind === "blocked") {
        return original;
    }
    const rejection = collectBoundedScriptParameterRejection(
        source,
        parsed.body,
        parsed.tokens,
        parsed.bindings,
        inheritedStrict,
    );
    return rejection === null ? original : rejection;
}
