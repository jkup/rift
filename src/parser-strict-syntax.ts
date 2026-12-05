import type { DeclarationPlanResult } from "./script-declarations.js";
import type { StructuralSource } from "./parser-structural-types.js";
import type { Location } from "./syntax.js";
import type { SyntaxCapability, SyntaxRule } from "./outcomes.js";

export function checkStrictSyntaxPlan(
    parsed: Extract<StructuralSource, { kind: "parsed" }>,
    plan: DeclarationPlanResult,
    certify: boolean,
): DeclarationPlanResult {
    const calls = checkStrictSites(parsed, plan, certify, parsed.callTargetCandidates, "call");
    const loops = checkStrictSites(
        parsed,
        calls,
        certify,
        parsed.forInInitializerCandidates,
        "for-in",
    );
    return checkStrictSites(parsed, loops, certify, parsed.withCandidates, "with");
}

function strictSiteDescription(kind: "call" | "for-in" | "with"): {
    ruleCode: SyntaxRule;
    capabilityCode: SyntaxCapability;
    message: string;
} {
    if (kind === "call") {
        return {
            ruleCode: "assignment-target",
            capabilityCode: "parse.assignment-target",
            message: "call target is invalid in strict code",
        };
    }
    return {
        ruleCode: "grammar-syntax",
        capabilityCode: "parse.expected-token",
        message:
            kind === "with"
                ? "with is forbidden in strict code"
                : "for-in initializer is invalid in strict code",
    };
}

function checkStrictSites(
    parsed: Extract<StructuralSource, { kind: "parsed" }>,
    plan: DeclarationPlanResult,
    certify: boolean,
    sites: readonly Location[],
    kind: "call" | "for-in" | "with",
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
            const description = strictSiteDescription(kind);
            return {
                kind: "blocked",
                goal: "Script",
                unit: plan.unit,
                rejection: certify
                    ? {
                          kind: "syntax-error",
                          ruleCode: description.ruleCode,
                      }
                    : {
                          kind: "unsupported-syntax",
                          capabilityCode: description.capabilityCode,
                      },
                diagnostic: {
                    phase: "parse",
                    name: "SyntaxError",
                    message: description.message,
                    loc,
                },
            };
        }
    }
    return plan;
}
