import type { ModuleLinkRecord } from "./module-link-record.js";
import {
    moduleExportedNames,
    importedObjectBinding,
    sourceBinding,
    resolveModuleExport,
    type ModuleExportBinding,
} from "./module-export-resolution.js";
import { languageFailure, type OperationContext, type ThrowCompletion } from "./runtime.js";
import type { DeclarationSite, Location } from "./syntax.js";

export type ModuleImportLink = {
    readonly local: DeclarationSite;
    readonly binding: ModuleExportBinding;
};
export type ModuleLinkPlan = {
    readonly module: ModuleLinkRecord;
    readonly imports: ModuleImportLink[];
    readonly exports: Map<string, ModuleExportBinding>;
};

function requireExport(
    module: ModuleLinkRecord,
    name: string,
    context: OperationContext,
    loc: Location,
): { type: "normal"; binding: ModuleExportBinding } | ThrowCompletion {
    const resolved = resolveModuleExport(module, name, context, loc);
    if (resolved.type === "throw") {
        return resolved;
    }
    if (resolved.resolution === null || resolved.resolution === "ambiguous") {
        return languageFailure(
            context.realm,
            "SyntaxError",
            "unresolvable module export: " + name,
            loc,
        );
    }
    return { type: "normal", binding: resolved.resolution };
}

export function prepareModuleLink(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): { type: "normal"; plan: ModuleLinkPlan } | ThrowCompletion {
    // Even an unused indirect export must resolve. Ambiguous star names alone
    // are allowed and omitted from the namespace, until explicitly imported.
    for (const entry of module.namedExports.values()) {
        if (entry.kind === "local") {
            continue;
        }
        const resolved = requireExport(module, entry.exportName, context, entry.loc);
        if (resolved.type === "throw") {
            return resolved;
        }
    }
    const imports: ModuleImportLink[] = [];
    for (const entry of module.syntax.imports) {
        if (entry.importName === null) {
            const binding = importedObjectBinding(module, entry.request);
            if (binding.name === sourceBinding) {
                // Validate before allocating any environments in this cycle.
                const source = binding.module.moduleSource(context, entry.local.loc);
                if (source.type === "throw") {
                    return source;
                }
            }
            imports.push({ local: entry.local, binding });
            continue;
        }
        const target = module.dependency(entry.request);
        const resolved = requireExport(target, entry.importName, context, entry.local.loc);
        if (resolved.type === "throw") {
            return resolved;
        }
        imports.push({ local: entry.local, binding: resolved.binding });
    }
    const exportedNames = moduleExportedNames(module, context, loc);
    if (exportedNames.type === "throw") {
        return exportedNames;
    }
    const exports = new Map<string, ModuleExportBinding>();
    for (const name of exportedNames.names) {
        const resolved = resolveModuleExport(module, name, context, loc);
        if (resolved.type === "throw") {
            return resolved;
        }
        if (resolved.resolution !== null && resolved.resolution !== "ambiguous") {
            exports.set(name, resolved.resolution);
        }
    }
    return { type: "normal", plan: { module, imports, exports } };
}
