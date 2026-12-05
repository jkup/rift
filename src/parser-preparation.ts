import { parseStructuralSource, prepareBeforeAssignmentAudit } from "./parser.js";
import { certifyAssignmentTarget } from "./parser-assignment-audit.js";
import { certifyClassDefinition } from "./parser-class-audit.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { SuperContext } from "./syntax.js";
import type { DeclarationNodes, DeclarationPlanResult } from "./script-declarations.js";

// Preparation alone may certify bounded rules after full-source parsing.
export function parseBoundedScriptPreparation(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
    inheritedStrict = false,
    newTargetAllowed = false,
    superContext: SuperContext = "none",
    privateNames: readonly string[] = [],
): DeclarationPlanResult {
    const original = prepareBeforeAssignmentAudit(
        unit,
        nodes,
        inheritedStrict,
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (
        original.kind === "blocked" &&
        original.rejection.kind === "unsupported-syntax" &&
        (original.rejection.capabilityCode === "parse.unexpected" ||
            original.rejection.capabilityCode === "parse.object-key")
    ) {
        const audit = parseStructuralSource(
            unit,
            null,
            true,
            "reference",
            newTargetAllowed,
            superContext,
            privateNames,
        );
        if (audit.kind === "blocked") {
            return certifyClassDefinition(
                original,
                inheritedStrict,
                newTargetAllowed,
                superContext,
                privateNames,
            );
        }
        const first = audit.earlyErrorCandidates[0];
        // Only resume the original rejected reference, never an unrelated parser
        // failure. The fresh audit must also cover every token and scope.
        if (
            first === undefined ||
            first.line !== original.diagnostic.loc.line ||
            first.column !== original.diagnostic.loc.column
        ) {
            return certifyClassDefinition(
                original,
                inheritedStrict,
                newTargetAllowed,
                superContext,
                privateNames,
            );
        }
        return certifyAssignmentTarget(original, audit, inheritedStrict, true);
    }
    if (
        original.kind !== "blocked" ||
        original.rejection.kind !== "unsupported-syntax" ||
        (original.rejection.capabilityCode !== "parse.assignment-target" &&
            original.rejection.capabilityCode !== "parse.binding-identifier")
    ) {
        return original;
    }
    const binding = original.rejection.capabilityCode === "parse.binding-identifier";
    const audit = parseStructuralSource(
        unit,
        null,
        true,
        binding ? "binding" : "assignment",
        newTargetAllowed,
        superContext,
        privateNames,
    );
    if (audit.kind === "blocked" || audit.earlyErrorCandidates.length === 0) {
        return original;
    }
    return certifyAssignmentTarget(original, audit, inheritedStrict, binding);
}
