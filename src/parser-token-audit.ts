import { parseStructuralSource } from "./parser-source.js";
import {
    collectNumericAssignmentAudit,
    type DeclarationPlanResult,
} from "./script-declarations.js";
import type { SuperContext } from "./syntax.js";

export function certifyTokenSyntax(
    original: DeclarationPlanResult,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        !["lex.numeric-literal", "lex.string-escape", "lex.character"].includes(
            original.rejection.capabilityCode,
        )
    ) {
        return original;
    }
    const audit = parseStructuralSource(
        original.unit,
        null,
        true,
        "token",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        audit.kind === "blocked" ||
        !audit.earlyErrorCandidates.some(
            (loc) =>
                loc.line === original.diagnostic.loc.line &&
                loc.column === original.diagnostic.loc.column,
        )
    ) {
        return original;
    }
    // Recovery tokens are evidence only. Complete parsing and the unchanged
    // declaration audit must both succeed before the original error is certified.
    const scope = collectNumericAssignmentAudit(
        original.unit,
        audit.body,
        audit.tokens,
        audit.bindings,
        [],
        inheritedStrict,
    );
    if (scope.kind !== "none") {
        return original;
    }
    return { ...original, rejection: { kind: "syntax-error", ruleCode: "token-syntax" } };
}
