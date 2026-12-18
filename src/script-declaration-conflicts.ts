import type { ScriptSourceUnit } from "./script-metadata.js";
import type { DeclarationPlanResult, BlockFunctionAudit } from "./script-declarations.js";
import type { Declaration, DeclarationScope, DeclarationConflict } from "./script-declarations.js";
import type { DeclarationSite, Diagnostic } from "./syntax.js";

export function declarationConflict(
    scope: DeclarationScope,
    declarations: readonly Declaration[],
    nonLegacyScopes: Set<number> | null = null,
): DeclarationConflict | null {
    const lexicals = new Map<string, Declaration>();
    for (const id of scope.lexicalDeclarations) {
        const declaration = declarations[id],
            site = declaration.site;
        const first = lexicals.get(site.name);
        if (
            first !== undefined &&
            !allowsDuplicateBlockFunction(scope, first, declaration, nonLegacyScopes)
        ) {
            return { kind: "duplicate-lexical", scope: scope.id, first: first.site, second: site };
        }
        lexicals.set(site.name, declaration);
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
            return { kind: "formal-lexical", scope: scope.id, first, second: second.site };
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

export function allowsDuplicateBlockFunction(
    scope: DeclarationScope,
    first: Declaration,
    second: Declaration,
    nonLegacyScopes: Set<number> | null,
): boolean {
    return (
        nonLegacyScopes !== null &&
        !scope.strict &&
        (scope.kind === "block" || scope.kind === "switch") &&
        first.kind === "function" &&
        second.kind === "function" &&
        first.functionScope !== null &&
        second.functionScope !== null &&
        !nonLegacyScopes.has(first.functionScope) &&
        !nonLegacyScopes.has(second.functionScope)
    );
}

// Preserve the legacy planner's boundary while bounded Script implements Annex B.
export function unsupportedSloppyDuplicate(
    scope: DeclarationScope,
    declarations: readonly Declaration[],
    nonLegacyScopes: Set<number>,
): Diagnostic | null {
    if (scope.strict) {
        return null;
    }
    const nonLegacyNames = new Set<string>();
    for (const id of scope.lexicalDeclarations) {
        const declaration = declarations[id];
        if (declaration.functionScope !== null && nonLegacyScopes.has(declaration.functionScope)) {
            nonLegacyNames.add(declaration.site.name);
        }
    }
    const functions = new Set<string>();
    for (const id of scope.lexicalDeclarations) {
        const declaration = declarations[id];
        if (declaration.kind !== "function") {
            continue;
        }
        if (functions.has(declaration.site.name) && !nonLegacyNames.has(declaration.site.name)) {
            return {
                phase: "parse",
                name: "SyntaxError",
                message: "duplicate sloppy block functions are unsupported",
                loc: declaration.site.loc,
            };
        }
        functions.add(declaration.site.name);
    }
    return null;
}

export function declarationConflictResult(
    unit: ScriptSourceUnit,
    conflict: DeclarationConflict,
): DeclarationPlanResult {
    const later = conflict.first.start > conflict.second.start ? conflict.first : conflict.second;
    return {
        kind: "conflict",
        goal: "Script",
        unit,
        consumedUnits: unit.text.length,
        conflict,
        diagnostic: {
            phase: "parse",
            name: "SyntaxError",
            message: conflict.kind + ": " + conflict.second.name,
            loc: { line: later.loc.line, column: later.loc.column },
        },
    };
}
