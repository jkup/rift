import { collectBoundedScriptPreparation } from "./script-declarations.js";
import type { StructuralSource } from "./parser-structural-types.js";
import type { ScriptSourceUnit } from "./script-metadata.js";

export function callTargetsAreStrict(
    unit: ScriptSourceUnit,
    audit: Extract<StructuralSource, { kind: "parsed" }>,
    inheritedStrict: boolean,
): boolean {
    if (audit.callTargetCandidates.length === 0) {
        return true;
    }
    const plan = collectBoundedScriptPreparation(
        unit,
        audit.body,
        audit.tokens,
        audit.bindings,
        null,
        inheritedStrict,
    );
    if (plan.kind !== "complete") {
        return false;
    }
    const offsets = new Map<string, number>();
    for (const token of audit.tokens) {
        offsets.set(token.loc.line + ":" + token.loc.column, token.start);
    }
    for (const candidate of audit.callTargetCandidates) {
        const offset = offsets.get(candidate.line + ":" + candidate.column);
        if (offset === undefined) {
            throw new Error("missing call target token");
        }
        // Strictness is inherited: any strict enclosing scope suffices. Scope
        // spans come from the same complete-source declaration analysis, including
        // function directives, parameter initializers and class strictness.
        let strict = false;
        for (const scope of plan.scopes) {
            if (scope.strict && scope.start <= offset && offset < scope.end) {
                strict = true;
                break;
            }
        }
        if (!strict) {
            return false;
        }
    }
    return true;
}
