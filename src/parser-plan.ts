import { parseStructuralSource } from "./parser.js";
import {
    collectBoundedScriptPreparation,
    collectDeclarationPlan,
    type DeclarationNodes,
    type DeclarationPlanResult,
} from "./script-declarations.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { SuperContext } from "./syntax.js";
import { checkStrictSyntaxPlan } from "./parser-strict-syntax.js";

export function parseStructuralPlan(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes | null,
    bounded: boolean,
    certifyBlockFunctions = false,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): DeclarationPlanResult {
    const source = { id: unit.id, text: unit.text };
    const parsed = parseStructuralSource(
        source,
        nodes,
        bounded,
        "none",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (parsed.kind === "blocked") {
        return parsed;
    }
    if (certifyBlockFunctions) {
        if (nodes === null) {
            throw new Error("preparation requires retained nodes");
        }
        return checkStrictSyntaxPlan(
            parsed,
            collectBoundedScriptPreparation(
                source,
                parsed.body,
                parsed.tokens,
                parsed.bindings,
                nodes,
                inheritedStrict,
            ),
            true,
        );
    }
    return checkStrictSyntaxPlan(
        parsed,
        collectDeclarationPlan(
            source,
            parsed.body,
            parsed.tokens,
            parsed.bindings,
            nodes,
            bounded,
            inheritedStrict,
        ),
        false,
    );
}

// Internal handoff: only a fresh parse can populate retained nodes.
// The public planner supplies no retention object.
export function parseDeclarationPlan(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes | null = null,
): DeclarationPlanResult {
    return parseStructuralPlan(unit, nodes, false);
}
export function parseBoundedScriptDeclarationPlan(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes | null = null,
): DeclarationPlanResult {
    return parseStructuralPlan(unit, nodes, true);
}
