import type { DeclarationScope, Declaration } from "./script-declarations.js";

// Pure selection only. Global admission must still perform its own reverse scan
// with observable checks; these IDs are not a precheck or execution capability.
export function selectFunctionDeclarations(
    scope: DeclarationScope,
    declarations: readonly Declaration[],
): readonly number[] {
    const selected = new Map<string, boolean>();
    const winners: number[] = [];
    for (let i = scope.varDeclarations.length - 1; i >= 0; i--) {
        const declaration = declarations[scope.varDeclarations[i]];
        if (declaration.kind === "function" && !selected.has(declaration.site.name)) {
            selected.set(declaration.site.name, true);
            winners.push(declaration.id);
        }
    }
    return winners.reverse();
}

// Annex B eligibility is computed per declaration, including duplicate block functions.
export function selectLegacyBlockFunctions(
    scopes: readonly DeclarationScope[],
    declarations: readonly Declaration[],
    nonLegacyFunctionScopes: Set<number>,
): number[] {
    const result: number[] = [];
    for (const declaration of declarations) {
        const scope = scopes[declaration.scope];
        if (
            declaration.kind !== "function" ||
            scope.strict ||
            (scope.kind !== "block" && scope.kind !== "switch")
        ) {
            continue;
        }
        if (
            declaration.functionScope !== null &&
            nonLegacyFunctionScopes.has(declaration.functionScope)
        ) {
            continue;
        }
        if (legacyBindingEligible(declaration, scopes, declarations)) {
            result.push(declaration.id);
        }
    }
    return result;
}

function legacyBindingEligible(
    declaration: Declaration,
    scopes: readonly DeclarationScope[],
    declarations: readonly Declaration[],
): boolean {
    const name = declaration.site.name;
    const variableScope = scopes[declaration.variableScope];
    const scope = scopes[declaration.scope];
    let eligible = true;
    for (const formal of variableScope.formals) {
        if (formal.name === name) {
            eligible = false;
        }
    }
    let parent = scope.parent;
    while (eligible && parent !== null) {
        const enclosing: DeclarationScope = scopes[parent];
        if (enclosing.catchBindings !== undefined) {
            for (const site of enclosing.catchBindings) {
                if (site.name === name) {
                    eligible = false;
                }
            }
        }
        for (const id of enclosing.lexicalDeclarations) {
            const other = declarations[id];
            if (other.site.name === name) {
                eligible = false;
            }
        }
        if (parent === variableScope.id) {
            break;
        }
        parent = enclosing.parent;
    }
    return eligible;
}
