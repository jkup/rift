import type { DeclarationPlanResult } from "./script-declarations.js";
import type { StructuralSource } from "./parser-structural-types.js";
import type { Location } from "./syntax.js";

export function checkStrictSyntaxPlan(
    parsed: Extract<StructuralSource, { kind: "parsed" }>,
    plan: DeclarationPlanResult,
    certify: boolean,
): DeclarationPlanResult {
    const calls = checkStrictSites(parsed, plan, certify, parsed.callTargetCandidates, "call");
    return checkStrictSites(parsed, calls, certify, parsed.forInInitializerCandidates, "for-in");
}

function checkStrictSites(
    parsed: Extract<StructuralSource, { kind: "parsed" }>,
    plan: DeclarationPlanResult,
    certify: boolean,
    sites: readonly Location[],
    kind: "call" | "for-in",
): DeclarationPlanResult {
    if (plan.kind !== "complete" || sites.length === 0) {
        return plan;
    }
    const offsets = new Map<string, number>();
    for (const token of parsed.tokens) {
        offsets.set(token.loc.line + ":" + token.loc.column, token.start);
    }
    for (const loc of sites) {
        const offset = offsets.get(loc.line + ":" + loc.column);
        if (offset === undefined) {
            throw new Error("missing strict syntax token");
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
                    ? {
                          kind: "syntax-error",
                          ruleCode: kind === "call" ? "assignment-target" : "grammar-syntax",
                      }
                    : {
                          kind: "unsupported-syntax",
                          capabilityCode:
                              kind === "call" ? "parse.assignment-target" : "parse.expected-token",
                      },
                diagnostic: {
                    phase: "parse",
                    name: "SyntaxError",
                    message:
                        kind === "call"
                            ? "call target is invalid in strict code"
                            : "for-in initializer is invalid in strict code",
                    loc,
                },
            };
        }
    }
    return plan;
}
