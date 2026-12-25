import type { SyntheticModuleRecord } from "./synthetic-module.js";
import type { ExecutableScript } from "./script-record.js";
import type { ModuleSyntax, ExportEntry } from "./module-syntax.js";
import type { ModuleNamespace } from "./module-namespace.js";
import type { ThrowCompletion } from "./runtime.js";
import { ModuleEvaluationState } from "./module-evaluation-state.js";

export type NamedModuleExport = Exclude<ExportEntry, { kind: "star" }>;

// Internal graph state is separate from the opaque, parser-owned executable body.
// A loader connects requests before resolution; repeated requests retain identity.
export class ModuleLinkRecord {
    readonly evaluation = new ModuleEvaluationState();
    readonly syntax: ModuleSyntax;
    readonly namedExports: Map<string, NamedModuleExport> = new Map();
    readonly starRequests: number[] = [];
    private readonly dependencies: (ModuleLinkRecord | null)[] = [];
    namespace: ModuleNamespace | null = null;
    deferredNamespace: ModuleNamespace | null = null;
    linked = false;
    loaded = false;
    linkFailure: ThrowCompletion | null = null;

    constructor(readonly record: ExecutableScript | SyntheticModuleRecord) {
        const syntax = record.inspectModule();
        if (syntax === null) {
            throw new Error("Module record required");
        }
        this.syntax = syntax;
        for (const _request of syntax.requests) {
            this.dependencies.push(null);
        }
        const imports = new Map(syntax.imports.map((entry) => [entry.local.name, entry]));
        for (const entry of syntax.exports) {
            if (entry.kind === "star") {
                this.starRequests.push(entry.request);
                continue;
            }
            const imported = entry.kind === "local" ? imports.get(entry.localName) : undefined;
            if (imported === undefined) {
                this.namedExports.set(entry.exportName, entry);
            } else if (imported.importName === null) {
                this.namedExports.set(entry.exportName, {
                    kind: "namespace",
                    exportName: entry.exportName,
                    request: imported.request,
                    loc: entry.loc,
                });
            } else {
                this.namedExports.set(entry.exportName, {
                    kind: "indirect",
                    exportName: entry.exportName,
                    request: imported.request,
                    importName: imported.importName,
                    loc: entry.loc,
                });
            }
        }
    }

    private dependencySlot(request: number): number {
        if (!Number.isInteger(request) || request < 0 || request >= this.dependencies.length) {
            throw new Error("invalid module request");
        }
        return this.syntax.dependencySlots[request];
    }

    connect(request: number, target: ModuleLinkRecord): void {
        const slot = this.dependencySlot(request);
        if (target.record.realm !== this.record.realm) {
            throw new Error("foreign module dependency");
        }
        const previous = this.dependencies[slot];
        if (previous !== null && previous !== target) {
            throw new Error("module request already resolved");
        }
        this.dependencies[slot] = target;
    }

    loadedDependency(request: number): ModuleLinkRecord | null {
        return this.dependencies[this.dependencySlot(request)];
    }

    dependency(request: number): ModuleLinkRecord {
        const target = this.loadedDependency(request);
        if (target === null || target === undefined) {
            throw new Error("module request has not been loaded");
        }
        return target;
    }
}
