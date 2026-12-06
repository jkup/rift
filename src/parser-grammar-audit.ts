import { parseStructuralSource } from "./parser.js";
import {
    collectBoundedScriptPreparation,
    type DeclarationPlanResult,
} from "./script-declarations.js";
import type { SuperContext } from "./syntax.js";

export function certifyGrammarSyntax(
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
            "parse.property-name",
            "parse.expected-token",
            "parse.object-key",
            "parse.unexpected",
            "parse.assignment-target",
            "parse.declaration-statement",
            "parse.loop-context",
        ].includes(original.rejection.capabilityCode)
    ) {
        return original;
    }
    const audit = parseStructuralSource(
        original.unit,
        null,
        true,
        "grammar",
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
    // Use the existing complete-scope preparation proof. A second certified
    // early error is covered; an unsupported scope or resource stop still vetoes.
    const scope = collectBoundedScriptPreparation(
        original.unit,
        audit.body,
        audit.tokens,
        audit.bindings,
        null,
        inheritedStrict,
    );
    if (
        scope.kind !== "complete" &&
        !(scope.kind === "blocked" && scope.rejection.kind === "syntax-error")
    ) {
        return original;
    }
    return { ...original, rejection: { kind: "syntax-error", ruleCode: "grammar-syntax" } };
}
