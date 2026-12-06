import type { ModuleSyntax } from "./module-syntax.js";
import type { ScriptDeclarationPlan } from "./script-declaration-types.js";
import type { Diagnostic, Location } from "./syntax.js";

export function validateModuleDeclarations(
    plan: ScriptDeclarationPlan,
    module: ModuleSyntax,
): Diagnostic | null {
    const root = plan.scopes[0];
    const lexicals = new Map<string, Location>();
    for (const id of root.lexicalDeclarations) {
        const declaration = plan.declarations[id];
        lexicals.set(declaration.site.name, declaration.site.loc);
    }
    // Unlike Script, a Module's top-level function declarations are lexical.
    for (const id of root.varDeclarations) {
        const declaration = plan.declarations[id];
        if (declaration.kind === "function" && declaration.scope === 0) {
            if (lexicals.has(declaration.site.name)) {
                return moduleError(
                    "duplicate module binding: " + declaration.site.name,
                    declaration.site.loc,
                );
            }
            lexicals.set(declaration.site.name, declaration.site.loc);
        }
    }
    for (const entry of module.imports) {
        if (lexicals.has(entry.local.name)) {
            return moduleError("duplicate module binding: " + entry.local.name, entry.local.loc);
        }
        lexicals.set(entry.local.name, entry.local.loc);
    }
    const declared = new Set<string>(lexicals.keys());
    for (const id of root.varDeclarations) {
        const declaration = plan.declarations[id];
        if (declaration.kind === "function" && declaration.scope === 0) {
            continue;
        }
        if (lexicals.has(declaration.site.name)) {
            return moduleError(
                "conflicting module binding: " + declaration.site.name,
                declaration.site.loc,
            );
        }
        declared.add(declaration.site.name);
    }
    const exported = new Set<string>();
    for (const entry of module.exports) {
        if (entry.kind === "star") {
            continue;
        }
        if (exported.has(entry.exportName)) {
            return moduleError("duplicate export: " + entry.exportName, entry.loc);
        }
        exported.add(entry.exportName);
        if (entry.kind === "local" && !declared.has(entry.localName)) {
            return moduleError("export is not declared: " + entry.localName, entry.loc);
        }
    }
    return null;
}

function moduleError(message: string, loc: Location): Diagnostic {
    return { phase: "parse", name: "SyntaxError", message, loc };
}
