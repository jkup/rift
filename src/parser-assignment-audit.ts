import type { Expr, Stmt } from "./syntax.js";
import type { Token } from "./lexer.js";
import {
    collectNumericAssignmentAudit,
    collectBoundedScriptPreparation,
    type NumericAssignmentCandidate,
    type DeclarationPlanResult,
    type ParsedBinding,
} from "./script-declarations.js";

export function certifyAssignmentTarget(
    original: DeclarationPlanResult,
    audit: { body: Stmt[]; tokens: Token[]; bindings: Map<number, ParsedBinding[]> },
    inheritedStrict: boolean,
    binding = false,
): DeclarationPlanResult {
    if (original.kind !== "blocked") {
        throw new Error("assignment certification requires a blocked preparation");
    }
    // Reuse the declaration audit's whole-source scope veto, with no numeric
    // candidates. Neither this audit tree nor its nodes can become executable.
    const scope = collectNumericAssignmentAudit(
        original.unit,
        audit.body,
        audit.tokens,
        audit.bindings,
        [],
        inheritedStrict,
    );
    if (
        scope.kind !== "none" &&
        !(binding && certifiedBindingScope(original, audit, inheritedStrict))
    ) {
        return original;
    }
    return {
        ...original,
        rejection: {
            kind: "syntax-error",
            ruleCode: binding ? "restricted-identifier" : "assignment-target",
        },
    };
}

export function recordNumericAssignment(
    target: Expr,
    operator: Token,
    source: string,
    numericTokens: Map<Expr, Token>,
    candidates: NumericAssignmentCandidate[],
): boolean {
    const numeric = numericTokens.get(target),
        op = operator.text;
    if (numeric === undefined) {
        return false;
    }
    if (
        op !== "=" &&
        op !== "+=" &&
        op !== "-=" &&
        op !== "*=" &&
        op !== "/=" &&
        op !== "%=" &&
        op !== "**=" &&
        op !== "&=" &&
        op !== "|=" &&
        op !== "^=" &&
        op !== "<<=" &&
        op !== ">>=" &&
        op !== ">>>=" &&
        op !== "&&=" &&
        op !== "||=" &&
        op !== "??=" &&
        op !== "++" &&
        op !== "--"
    ) {
        return false;
    }
    // Continued audit trees have no retained or executable authority.
    candidates.push({
        ruleCode: "assignment-target",
        target: {
            text: source.slice(numeric.start, numeric.end),
            start: numeric.start,
            end: numeric.end,
            loc: { line: numeric.loc.line, column: numeric.loc.column },
        },
        operator: {
            text: op,
            start: operator.start,
            end: operator.end,
            loc: { line: operator.loc.line, column: operator.loc.column },
        },
    });
    return true;
}

export function certifiedBindingScope(
    original: DeclarationPlanResult,
    audit: { body: Stmt[]; tokens: Token[]; bindings: Map<number, ParsedBinding[]> },
    inheritedStrict: boolean,
): boolean {
    const scope = collectBoundedScriptPreparation(
        original.unit,
        audit.body,
        audit.tokens,
        audit.bindings,
        null,
        inheritedStrict,
    );
    return (
        scope.kind === "blocked" &&
        scope.rejection.kind === "syntax-error" &&
        (scope.rejection.ruleCode === "strict-reserved-identifier" ||
            scope.rejection.ruleCode === "restricted-identifier")
    );
}
