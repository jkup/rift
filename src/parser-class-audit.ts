import { parseStructuralSource } from "./parser.js";
import {
    collectNumericAssignmentAudit,
    type DeclarationPlanResult,
} from "./script-declarations.js";
import type { SuperContext } from "./syntax.js";

export function certifyClassDefinition(
    original: DeclarationPlanResult,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    if (original.kind !== "blocked" || original.rejection.kind !== "unsupported-syntax") {
        return original;
    }
    const audit = parseStructuralSource(
        original.unit,
        null,
        true,
        "class",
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
    // Use the whole-source scope veto without numeric candidates. The continued
    // class tree is rejection evidence only and can never retain executable nodes.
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
    return { ...original, rejection: { kind: "syntax-error", ruleCode: "class-definition" } };
}
