import type { DeclarationPlanResult } from "./script-declarations.js";
import type { StructuralSource } from "./parser-structural-types.js";

export function checkCallTargetPlan(
    parsed: Extract<StructuralSource, { kind: "parsed" }>,
    plan: DeclarationPlanResult,
    certify: boolean,
): DeclarationPlanResult {
    if (plan.kind !== "complete" || parsed.callTargetCandidates.length === 0) {
        return plan;
    }
    const offsets = new Map<string, number>();
    for (const token of parsed.tokens) {
        offsets.set(token.loc.line + ":" + token.loc.column, token.start);
    }
    for (const loc of parsed.callTargetCandidates) {
        const offset = offsets.get(loc.line + ":" + loc.column);
        if (offset === undefined) {
            throw new Error("missing call target token");
        }
        // Scope spans include parameter initializers and inherited strictness.
        // Computed object method names stay in their outer scope.
        const strict = plan.scopes.some(
            (scope, _index, _array) => scope.strict && scope.start <= offset && offset < scope.end,
        );
        if (strict) {
            return {
                kind: "blocked",
                goal: "Script",
                unit: plan.unit,
                rejection: certify
                    ? { kind: "syntax-error", ruleCode: "assignment-target" }
                    : { kind: "unsupported-syntax", capabilityCode: "parse.assignment-target" },
                diagnostic: {
                    phase: "parse",
                    name: "SyntaxError",
                    message: "call target is invalid in strict code",
                    loc,
                },
            };
        }
    }
    return plan;
}
