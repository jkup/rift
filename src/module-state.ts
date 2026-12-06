import { ModuleEnvironment } from "./module-environment.js";
import type { ModuleSyntax } from "./module-syntax.js";
import type { ScriptDeclarationPlan } from "./script-declaration-types.js";
import type { Realm } from "./realm.js";
import { GuestObject, normal, type OperationContext, type ValueCompletion } from "./runtime.js";
import { createModuleLocalBindings, initializeModuleFunctions } from "./module-instantiation.js";

export class ModuleState {
    environment: ModuleEnvironment | null = null;
    private initialized: ValueCompletion | null = null;
    private meta: GuestObject | null = null;

    constructor(readonly syntax: ModuleSyntax) {}

    importMeta(): GuestObject {
        if (this.meta === null) {
            this.meta = new GuestObject(null);
        }
        return this.meta;
    }

    allocate(
        plan: ScriptDeclarationPlan,
        realm: Realm,
        context: OperationContext,
    ): ValueCompletion {
        if (context.realm !== realm) {
            throw new Error("foreign module operation context");
        }
        if (this.environment !== null) {
            return normal();
        }
        const environment = new ModuleEnvironment({
            kind: "global",
            record: realm.globalEnvironment,
        });
        const created = createModuleLocalBindings(plan, environment, context);
        if (created.type === "throw") {
            return created;
        }
        this.environment = environment;
        return normal();
    }

    initialize(
        plan: ScriptDeclarationPlan,
        context: OperationContext,
        materialize: (scope: number) => ValueCompletion,
    ): ValueCompletion {
        if (this.initialized !== null) {
            return this.initialized;
        }
        if (this.environment === null) {
            throw new Error("module environment has not been allocated");
        }
        this.initialized = initializeModuleFunctions(plan, this.environment, context, materialize);
        return this.initialized;
    }
}
