import { parseStructuralSource } from "./parser.js";
import { collectStrictParameterAudit, type DeclarationPlanResult } from "./script-declarations.js";
import type { SuperContext } from "./syntax.js";

export function certifyFormalParameters(
    original: DeclarationPlanResult,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        !["parse.duplicate-parameter", "parse.unexpected", "parse.object-key"].includes(
            original.rejection.capabilityCode,
        )
    ) {
        return original;
    }
    const audit = parseStructuralSource(
        original.unit,
        null,
        true,
        "formal",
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
    // The parameter audit validates the entire source and every scope while
    // permitting known duplicate formals. It never retains executable nodes.
    const scope = collectStrictParameterAudit(
        original.unit,
        audit.body,
        audit.tokens,
        audit.bindings,
        inheritedStrict,
    );
    if (scope.kind === "blocked") {
        return original;
    }
    return { ...original, rejection: { kind: "syntax-error", ruleCode: "formal-parameters" } };
}
