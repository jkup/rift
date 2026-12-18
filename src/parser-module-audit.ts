import type { StructuralAudit } from "./parser-structural-types.js";
import { ModuleSyntax } from "./module-syntax.js";
import { parseStructuralSource } from "./parser-source.js";
import { collectBoundedScriptPreparation } from "./script-declarations.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { Diagnostic } from "./syntax.js";
import type { Rejection } from "./outcomes.js";

// Rejection-only proof uses the same Module goal, including its lexical rules.
// A grammar recovery is certified only after the entire source and its scopes
// have been covered. Unsupported proposals and resource stops veto the proof.
export function certifyModuleSyntax(
    unit: ScriptSourceUnit,
    rejection: Rejection,
    diagnostic: Diagnostic,
): Rejection {
    if (rejection.kind !== "unsupported-syntax") {
        return rejection;
    }
    const purposes: StructuralAudit[] = ["grammar", "binding", "pattern"];
    for (const purpose of purposes) {
        if (coveredModuleError(unit, diagnostic, purpose)) {
            return {
                kind: "syntax-error",
                ruleCode: purpose === "pattern" ? "pattern-syntax" : "grammar-syntax",
            };
        }
    }
    return rejection;
}

function coveredModuleError(
    unit: ScriptSourceUnit,
    diagnostic: Diagnostic,
    purpose: StructuralAudit,
): boolean {
    const syntax = new ModuleSyntax();
    const audit = parseStructuralSource(unit, null, true, purpose, false, "none", [], syntax);
    if (audit.kind !== "parsed") {
        return false;
    }
    let matched = false;
    for (const loc of audit.earlyErrorCandidates) {
        if (loc.line === diagnostic.loc.line && loc.column === diagnostic.loc.column) {
            matched = true;
        }
    }
    if (!matched) {
        return false;
    }
    const scopes = collectBoundedScriptPreparation(
        unit,
        audit.body,
        audit.tokens,
        audit.bindings,
        null,
        true,
    );
    return (
        scopes.kind === "complete" ||
        (scopes.kind === "blocked" && scopes.rejection.kind === "syntax-error")
    );
}
