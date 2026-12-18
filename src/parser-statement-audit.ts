import { parseStructuralSource } from "./parser.js";
import {
    collectContextualEarlyErrorAudit,
    type DeclarationPlanResult,
} from "./script-declarations.js";
import type { SuperContext } from "./syntax.js";

export function certifyStatementPlacement(
    original: DeclarationPlanResult,
    inheritedStrict: boolean,
    newTargetAllowed: boolean,
    superContext: SuperContext,
    privateNames: readonly string[],
): DeclarationPlanResult {
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        (original.rejection.capabilityCode !== "parse.declaration-statement" &&
            original.rejection.capabilityCode !== "parse.unexpected")
    ) {
        return original;
    }
    const parsed = parseStructuralSource(
        original.unit,
        null,
        true,
        "statement",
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
            "statement",
        )
    ) {
        return original;
    }
    return { ...original, rejection: { kind: "syntax-error", ruleCode: "declaration-statement" } };
}
