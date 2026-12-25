import { moduleLinkComponents } from "./module-link-components.js";
import { deferredNamespaceBinding, sourceBinding } from "./module-export-resolution.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import { prepareModuleLink, type ModuleLinkPlan } from "./module-link-plan.js";
import { ModuleNamespace, type ResolvedModuleBinding } from "./module-namespace.js";
import { normal, type OperationContext, type ValueCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

const namespaceBinding = "*namespace*";

function allocateModuleNamespace(
    plan: ModuleLinkPlan,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const exports = new Map<string, ResolvedModuleBinding>();
    for (const [name, binding] of plan.exports) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        if (binding.name === sourceBinding) {
            const source = binding.module.moduleSource(context, loc);
            if (source.type === "throw") {
                return source;
            }
            exports.set(name, { source: source.value });
            continue;
        }
        exports.set(name, {
            environment: binding.module.record.moduleEnvironment(),
            name: binding.name === null ? namespaceBinding : binding.name,
        });
    }
    const namespace = new ModuleNamespace(exports);
    plan.module.namespace = namespace;
    const environment = plan.module.record.moduleEnvironment();
    const initialized = environment.initializeBinding(
        namespaceBinding,
        { kind: "object", object: namespace },
        context,
        loc,
    );
    if (initialized.type === "throw") {
        return initialized;
    }
    const deferred = new ModuleNamespace(exports, plan.module);
    plan.module.deferredNamespace = deferred;
    return environment.initializeBinding(
        deferredNamespaceBinding,
        { kind: "object", object: deferred },
        context,
        loc,
    );
}

function connectModuleImports(plan: ModuleLinkPlan, context: OperationContext): ValueCompletion {
    const environment = plan.module.record.moduleEnvironment();
    for (const entry of plan.imports) {
        const tick = context.tick(entry.local.loc);
        if (tick.type === "throw") {
            return tick;
        }
        const binding = entry.binding;
        if (binding.name === sourceBinding) {
            const source = binding.module.moduleSource(context, entry.local.loc);
            if (source.type === "throw") {
                return source;
            }
            const created = environment.createImmutableBinding(entry.local.name, entry.local.loc);
            if (created.type === "throw") {
                return created;
            }
            const initialized = environment.initializeBinding(
                entry.local.name,
                source.value,
                context,
                entry.local.loc,
            );
            if (initialized.type === "throw") {
                return initialized;
            }
            continue;
        }
        // Namespace re-exports use the same inaccessible cell as a direct
        // namespace import. The cell is initialized before any guest can read it.
        const created = environment.createImportBinding(
            entry.local.name,
            binding.module.record.moduleEnvironment(),
            binding.name === null ? namespaceBinding : binding.name,
            context,
            entry.local.loc,
        );
        if (created.type === "throw") {
            return created;
        }
    }
    return plan.module.record.initializeModuleFunctions(context);
}

function instantiateModuleLinks(
    plans: ModuleLinkPlan[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    // Allocate every local before aliases. Namespace cells break namespace
    // cycles without recursively constructing objects or taking value snapshots.
    for (const plan of plans) {
        const allocated = plan.module.record.allocateModuleEnvironment(context);
        if (allocated.type === "throw") {
            return allocated;
        }
        const environment = plan.module.record.moduleEnvironment();
        for (const name of [namespaceBinding, deferredNamespaceBinding]) {
            const created = environment.createImmutableBinding(name, loc);
            if (created.type === "throw") {
                return created;
            }
        }
    }
    for (const plan of plans) {
        const namespace = allocateModuleNamespace(plan, context, loc);
        if (namespace.type === "throw") {
            return namespace;
        }
    }
    for (const plan of plans) {
        const connected = connectModuleImports(plan, context);
        if (connected.type === "throw") {
            return connected;
        }
    }
    return normal();
}

function linkComponent(
    modules: ModuleLinkRecord[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const plans: ModuleLinkPlan[] = [];
    for (const module of modules) {
        const prepared = prepareModuleLink(module, context, loc);
        if (prepared.type === "throw") {
            return prepared;
        }
        plans.push(prepared.plan);
    }
    const instantiated = instantiateModuleLinks(plans, context, loc);
    for (const module of modules) {
        if (instantiated.type === "throw") {
            // A fatal budget stop may leave initialized cells. Retain that stop
            // instead of retrying a partly initialized environment.
            module.linkFailure = instantiated;
        } else {
            module.linked = true;
        }
    }
    return instantiated;
}

export function linkModuleGraph(
    root: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (root.record.realm !== context.realm) {
        throw new Error("foreign module operation context");
    }
    if (root.linked) {
        return normal();
    }
    const pending = moduleLinkComponents(root, context, loc);
    if (pending.type === "throw") {
        return pending;
    }
    for (const component of pending.components) {
        const linked = linkComponent(component, context, loc);
        if (linked.type === "throw") {
            if (
                linked.origin.kind === "resource-limit" ||
                linked.origin.kind === "unsupported-operation"
            ) {
                root.linkFailure = linked;
            }
            return linked;
        }
    }
    return normal();
}
