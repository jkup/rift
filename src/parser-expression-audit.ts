import { parseStructuralSource } from "./parser.js";
import {
    collectContextualEarlyErrorAudit,
    type DeclarationPlanResult,
} from "./script-declarations.js";
import type { SuperContext } from "./syntax.js";

export function certifyExpressionSyntax(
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
            "parse.unexpected",
            "parse.expected-token",
            "parse.prototype-literal",
            "parse.delete-identifier",
            "parse.property-name",
        ].includes(original.rejection.capabilityCode)
    ) {
        return original;
    }
    const parsed = parseStructuralSource(
        original.unit,
        null,
        true,
        "expression",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        parsed.kind === "blocked" ||
        !collectContextualEarlyErrorAudit(
            original.unit,
            parsed.body,
            parsed.tokens,
            parsed.bindings,
            parsed.earlyErrorCandidates,
            original.diagnostic.loc,
            inheritedStrict,
            "expression",
        )
    ) {
        return original;
    }
    return { ...original, rejection: { kind: "syntax-error", ruleCode: "expression-syntax" } };
}
