import type { DeclarationScope } from "./script-declaration-types.js";
import type { DeclarationSite, Diagnostic } from "./syntax.js";

function patternConflict(
    scope: DeclarationScope,
    handler: DeclarationScope,
): DeclarationSite | null {
    const bindings = scope.catchBindings;
    if (bindings === undefined || scope.catchParameter !== null || handler.parent !== scope.id) {
        throw new Error("invalid catch pattern scope");
    }
    const names = new Set<string>();
    for (const site of bindings) {
        if (
            names.has(site.name) ||
            handler.lexicalNames.includes(site.name) ||
            handler.varNames.includes(site.name)
        ) {
            return site;
        }
        names.add(site.name);
    }
    return null;
}

export function catchRestriction(
    scope: DeclarationScope,
    scopes: readonly DeclarationScope[],
    bounded: boolean,
): Diagnostic | null {
    if (scope.kind !== "catch") {
        return null;
    }
    const handler = scopes[scope.id + 1];
    if (scope.catchBindings !== undefined) {
        const conflict = patternConflict(scope, handler);
        return conflict === null
            ? null
            : {
                  phase: "parse",
                  name: "SyntaxError",
                  message: "catch pattern binding conflict",
                  loc: conflict.loc,
              };
    }
    const parameter = scope.catchParameter;
    if (parameter === null || handler.parent !== scope.id) {
        throw new Error("invalid catch scope");
    }
    if (
        (!bounded && !scope.strict) ||
        handler.lexicalNames.includes(parameter.name) ||
        (!bounded && handler.varNames.includes(parameter.name))
    ) {
        return {
            phase: "parse",
            name: "SyntaxError",
            message: "unsupported catch binding conflict or non-strict catch",
            loc: parameter.loc,
        };
    }
    return null;
}
