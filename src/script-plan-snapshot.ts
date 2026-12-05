import type { ScriptDeclarationPlan } from "./script-declarations.js";
import type { DeclarationSite } from "./syntax.js";
import type { StrictnessMetadata } from "./script-metadata.js";

export function copyDeclarationPlan(plan: ScriptDeclarationPlan): ScriptDeclarationPlan {
    const result: ScriptDeclarationPlan = {
        kind: "complete",
        goal: "Script",
        unit: { id: plan.unit.id, text: plan.unit.text },
        consumedUnits: plan.consumedUnits,
        strictness: copyStrictness(plan.strictness),
        scopes: plan.scopes.map((scope) => ({
            id: scope.id,
            kind: scope.kind,
            parent: scope.parent,
            catchParameter: scope.catchParameter === null ? null : copySite(scope.catchParameter),
            ...(scope.catchBindings === undefined
                ? {}
                : { catchBindings: scope.catchBindings.map(copySite) }),
            start: scope.start,
            end: scope.end,
            strict: scope.strict,
            formals: scope.formals.map(copySite),
            lexicalDeclarations: scope.lexicalDeclarations.slice(),
            varDeclarations: scope.varDeclarations.slice(),
            lexicalNames: scope.lexicalNames.slice(),
            varNames: scope.varNames.slice(),
        })),
        declarations: plan.declarations.map((declaration) => ({
            id: declaration.id,
            kind: declaration.kind,
            site: copySite(declaration.site),
            scope: declaration.scope,
            variableScope: declaration.variableScope,
            functionScope: declaration.functionScope,
            initializer:
                declaration.initializer === null
                    ? null
                    : {
                          start: declaration.initializer.start,
                          end: declaration.initializer.end,
                      },
        })),
        functions: plan.functions.map((fn) => ({
            scope: fn.scope,
            declaration: fn.declaration,
            start: fn.start,
            end: fn.end,
            strictness: copyStrictness(fn.strictness),
        })),
    };
    return plan.legacyBlockFunctions === undefined
        ? result
        : { ...result, legacyBlockFunctions: plan.legacyBlockFunctions.slice() };
}
export function copySite(site: DeclarationSite): DeclarationSite {
    return {
        name: site.name,
        start: site.start,
        end: site.end,
        loc: { line: site.loc.line, column: site.loc.column },
    };
}
function copyStrictness(strictness: StrictnessMetadata): StrictnessMetadata {
    return {
        ownStrict: strictness.ownStrict,
        inheritedStrict: strictness.inheritedStrict,
        strict: strictness.strict,
        directives: strictness.directives.map((d) => ({
            start: d.start,
            end: d.end,
            statementEnd: d.statementEnd,
            loc: { line: d.loc.line, column: d.loc.column },
            raw: d.raw,
            useStrict: d.useStrict,
        })),
    };
}
