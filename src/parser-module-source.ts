import { certifyModuleSyntax } from "./parser-module-audit.js";
import { ModuleSyntax } from "./module-syntax.js";
import { parseStructuralSource } from "./parser-source.js";
import { checkStrictSyntaxPlan } from "./parser-strict-syntax.js";
import { collectBoundedScriptPreparation } from "./script-declarations.js";
import { validateModuleDeclarations } from "./module-declaration-validation.js";
import type { DeclarationNodes, ScriptDeclarationPlan } from "./script-declaration-types.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { Diagnostic } from "./syntax.js";
import type { Rejection } from "./outcomes.js";

export type ModuleDeclarationPreparation =
    | {
          readonly kind: "complete";
          readonly goal: "Module";
          readonly bodyPlan: ScriptDeclarationPlan;
          readonly syntax: ModuleSyntax;
      }
    | {
          readonly kind: "blocked";
          readonly goal: "Module";
          readonly unit: ScriptSourceUnit;
          readonly rejection: Rejection;
          readonly diagnostic: Diagnostic;
      };

// Share declaration/body analysis, while the Module parse goal controls grammar,
// lexical comments, strictness and module-only declaration restrictions. This is
// an internal parser handoff, not an executable record or an AST execution API.
export function parseModulePreparation(
    unit: ScriptSourceUnit,
    nodes: DeclarationNodes,
): ModuleDeclarationPreparation {
    const source = { id: unit.id, text: unit.text };
    const syntax = new ModuleSyntax();
    const parsed = parseStructuralSource(source, nodes, true, "none", false, "none", [], syntax);
    if (parsed.kind === "blocked") {
        return {
            kind: "blocked",
            goal: "Module",
            unit: source,
            rejection: certifyModuleSyntax(source, parsed.rejection, parsed.diagnostic),
            diagnostic: parsed.diagnostic,
        };
    }
    const plan = checkStrictSyntaxPlan(
        parsed,
        collectBoundedScriptPreparation(
            source,
            parsed.body,
            parsed.tokens,
            parsed.bindings,
            nodes,
            true,
        ),
        true,
    );
    if (plan.kind !== "complete") {
        return {
            kind: "blocked",
            goal: "Module",
            unit: source,
            rejection:
                plan.kind === "blocked"
                    ? plan.rejection
                    : { kind: "syntax-error", ruleCode: "declaration-conflict" },
            diagnostic: plan.diagnostic,
        };
    }
    const diagnostic = validateModuleDeclarations(plan, syntax);
    if (diagnostic !== null) {
        return {
            kind: "blocked",
            goal: "Module",
            unit: source,
            rejection: { kind: "syntax-error", ruleCode: "declaration-conflict" },
            diagnostic,
        };
    }
    return { kind: "complete", goal: "Module", bodyPlan: plan, syntax };
}
