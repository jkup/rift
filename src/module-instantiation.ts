import type { ModuleEnvironment } from "./module-environment.js";
import type { ScriptDeclarationPlan } from "./script-declaration-types.js";
import { normal, UNDEFINED, type OperationContext, type ValueCompletion } from "./runtime.js";

export function createModuleLocalBindings(
    plan: ScriptDeclarationPlan,
    environment: ModuleEnvironment,
    context: OperationContext,
): ValueCompletion {
    const root = plan.scopes[0];
    const created = new Set<string>();
    for (const id of [...root.lexicalDeclarations, ...root.varDeclarations]) {
        const declaration = plan.declarations[id];
        const name = declaration.site.name;
        if (created.has(name)) {
            continue;
        }
        const tick = context.tick(declaration.site.loc);
        if (tick.type === "throw") {
            return tick;
        }
        const binding =
            declaration.kind === "const"
                ? environment.createImmutableBinding(name, declaration.site.loc)
                : environment.createMutableBinding(name, declaration.site.loc);
        if (binding.type === "throw") {
            return binding;
        }
        created.add(name);
        if (declaration.kind === "var") {
            const initialized = environment.initializeBinding(
                name,
                UNDEFINED,
                context,
                declaration.site.loc,
            );
            if (initialized.type === "throw") {
                return initialized;
            }
        }
    }
    return normal();
}

export function initializeModuleFunctions(
    plan: ScriptDeclarationPlan,
    environment: ModuleEnvironment,
    context: OperationContext,
    materialize: (scope: number) => ValueCompletion,
): ValueCompletion {
    const root = plan.scopes[0];
    for (const id of root.varDeclarations) {
        const declaration = plan.declarations[id];
        if (declaration.kind !== "function" || declaration.scope !== 0) {
            continue;
        }
        if (declaration.functionScope === null) {
            throw new Error("module function lacks a function scope");
        }
        const value = materialize(declaration.functionScope);
        if (value.type === "throw") {
            return value;
        }
        const initialized = environment.initializeBinding(
            declaration.site.name,
            value.value,
            context,
            declaration.site.loc,
        );
        if (initialized.type === "throw") {
            return initialized;
        }
    }
    return normal();
}
