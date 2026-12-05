import { parseStructuralSource } from "./parser.js";
import {
    collectNumericAssignmentAudit,
    type DeclarationPlanResult,
} from "./script-declarations.js";
import type { SuperContext } from "./syntax.js";

export function certifyControlFlow(
    original: DeclarationPlanResult,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        ![
            "parse.loop-context",
            "parse.line-terminator",
            "parse.throw-expression",
            "parse.expected-token",
            "parse.unexpected",
            "parse.assignment-target",
        ].includes(original.rejection.capabilityCode)
    ) {
        return original;
    }
    const audit = parseStructuralSource(
        original.unit,
        null,
        true,
        "control",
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
    // Empty candidates request only the declaration audit's whole-source veto.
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
    return { ...original, rejection: { kind: "syntax-error", ruleCode: "control-flow" } };
}
