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
