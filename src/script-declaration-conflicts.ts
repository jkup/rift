import type { DeclarationPlanResult, BlockFunctionAudit } from "./script-declarations.js";
import type { Declaration, DeclarationScope, DeclarationConflict } from "./script-declarations.js";
import type { DeclarationSite } from "./syntax.js";

export function declarationConflict(
    scope: DeclarationScope,
    declarations: readonly Declaration[],
): DeclarationConflict | null {
    const lexicals = new Map<string, DeclarationSite>();
    for (const id of scope.lexicalDeclarations) {
        const site = declarations[id].site;
        const first = lexicals.get(site.name);
        if (first !== undefined) {
            return { kind: "duplicate-lexical", scope: scope.id, first, second: site };
        }
        lexicals.set(site.name, site);
    }
    const vars = new Map<string, DeclarationSite>();
    for (const id of scope.varDeclarations) {
        const site = declarations[id].site;
        if (!vars.has(site.name)) {
            vars.set(site.name, site);
        }
    }
    for (const id of scope.lexicalDeclarations) {
        const first = declarations[id].site;
        const second = vars.get(first.name);
        if (second !== undefined) {
            return { kind: "lexical-var", scope: scope.id, first, second };
        }
    }
    for (const first of scope.formals) {
        const second = lexicals.get(first.name);
        if (second !== undefined) {
            return { kind: "formal-lexical", scope: scope.id, first, second };
        }
    }
    return null;
}

// Only preparation consumes this proof. The public declaration planner and
// isolated audit APIs retain their original results and non-executable evidence.
export function certifyDeclarationConflicts(
    ordinary: DeclarationPlanResult,
    audit: BlockFunctionAudit,
): DeclarationPlanResult {
    if (ordinary.kind !== "conflict") {
        return ordinary;
    }
    const unit = ordinary.unit;
    if (audit.kind === "blocked" && audit.reason === "other-conflict") {
        return {
            kind: "blocked",
            goal: "Script",
            unit,
            diagnostic: ordinary.diagnostic,
            rejection: { kind: "syntax-error", ruleCode: "declaration-conflict" },
        };
    }
    if (audit.kind !== "eligible") {
        return ordinary;
    }
    if (
        audit.candidates.length === 0 ||
        ordinary.kind !== "conflict" ||
        audit.sourceUnits !== unit.text.length ||
        audit.consumedUnits !== unit.text.length
    ) {
        throw new Error("invalid block rule certification");
    }
    const candidate = audit.candidates[0];
    return {
        kind: "blocked",
        goal: "Script",
        unit,
        rejection: { kind: "syntax-error", ruleCode: "duplicate-block-lexical-function" },
        diagnostic: {
            phase: "parse",
            name: "SyntaxError",
            message: "duplicate block lexical function: " + candidate.second.name,
            loc: { line: candidate.second.loc.line, column: candidate.second.loc.column },
        },
    };
}

export function otherConflict(
    kind: string,
    first: DeclarationSite,
    second: DeclarationSite,
): BlockFunctionAudit {
    const later = first.start > second.start ? first : second;
    return {
        kind: "blocked",
        reason: "other-conflict",
        rejection: null,
        diagnostic: {
            phase: "parse",
            name: "SyntaxError",
            message: kind + ": " + second.name,
            loc: { line: later.loc.line, column: later.loc.column },
        },
    };
}
