import type { ModuleLinkRecord } from "./module-link-record.js";
import type { OperationContext, ThrowCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

export type ModuleExportBinding = {
    readonly module: ModuleLinkRecord;
    readonly name: string | null;
};
// An unspellable local keeps a deferred namespace distinct from the eager
// namespace through re-exports and ambiguity checks.
export const deferredNamespaceBinding = "*deferred-namespace*";

export const sourceBinding = "*module-source*";

export function importedObjectBinding(
    module: ModuleLinkRecord,
    request: number,
): ModuleExportBinding {
    const phase = module.syntax.requests[request].phase;
    const target = module.dependency(request);
    if (phase === "source") {
        return { module: target, name: sourceBinding };
    }
    return { module: target, name: phase === "defer" ? deferredNamespaceBinding : null };
}
export type ModuleExportResolution = ModuleExportBinding | null | "ambiguous";
type ResolutionFrame = {
    module: ModuleLinkRecord;
    name: string;
    entered: boolean;
    nextStar: number;
    resolution: ModuleExportResolution;
};
type ExportStep =
    | { kind: "result"; resolution: ModuleExportResolution }
    | { kind: "redirect"; module: ModuleLinkRecord; name: string }
    | { kind: "stars" };

function firstExportStep(module: ModuleLinkRecord, name: string): ExportStep {
    const entry = module.namedExports.get(name);
    if (entry === undefined) {
        return name === "default" ? { kind: "result", resolution: null } : { kind: "stars" };
    }
    if (entry.kind === "local") {
        return { kind: "result", resolution: { module, name: entry.localName } };
    }
    if (entry.kind === "namespace") {
        return { kind: "result", resolution: importedObjectBinding(module, entry.request) };
    }
    const target = module.dependency(entry.request);
    return { kind: "redirect", module: target, name: entry.importName };
}

function mergeStarResolution(
    left: ModuleExportResolution,
    right: ModuleExportResolution,
): ModuleExportResolution {
    if (left === "ambiguous" || right === "ambiguous") {
        return "ambiguous";
    }
    if (left === null) {
        return right;
    }
    if (right === null) {
        return left;
    }
    return left.module === right.module && left.name === right.name ? left : "ambiguous";
}

function resolutionFrame(module: ModuleLinkRecord, name: string): ResolutionFrame {
    return { module, name, entered: false, nextStar: 0, resolution: null };
}

// ResolveExport's visited pairs are shared across every branch of this walk.
// Explicit frames and tail redirects keep arbitrary graph depth off the host stack.
export function resolveModuleExport(
    module: ModuleLinkRecord,
    name: string,
    context: OperationContext,
    loc: Location,
): { type: "normal"; resolution: ModuleExportResolution } | ThrowCompletion {
    const stack: ResolutionFrame[] = [resolutionFrame(module, name)];
    const visited = new Map<ModuleLinkRecord, Set<string>>();
    while (stack.length !== 0) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const frame = stack[stack.length - 1];
        if (!frame.entered) {
            let names = visited.get(frame.module);
            if (names === undefined) {
                names = new Set();
                visited.set(frame.module, names);
            }
            const step = names.has(frame.name)
                ? { kind: "result" as const, resolution: null }
                : firstExportStep(frame.module, frame.name);
            names.add(frame.name);
            if (step.kind === "redirect") {
                frame.module = step.module;
                frame.name = step.name;
                continue;
            }
            frame.entered = true;
            if (step.kind === "result") {
                frame.resolution = step.resolution;
                frame.nextStar = frame.module.starRequests.length;
            }
        }
        if (frame.resolution !== "ambiguous" && frame.nextStar < frame.module.starRequests.length) {
            const request = frame.module.starRequests[frame.nextStar];
            frame.nextStar++;
            stack.push(resolutionFrame(frame.module.dependency(request), frame.name));
            continue;
        }
        stack.pop();
        if (stack.length === 0) {
            return { type: "normal", resolution: frame.resolution };
        }
        const parent = stack[stack.length - 1];
        parent.resolution = mergeStarResolution(parent.resolution, frame.resolution);
    }
    throw new Error("missing module export resolution");
}

export function moduleExportedNames(
    root: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): { type: "normal"; names: string[] } | ThrowCompletion {
    const names = new Set<string>();
    const visited = new Set<ModuleLinkRecord>();
    const pending = [root];
    while (pending.length !== 0) {
        const module = pending.pop()!;
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        if (visited.has(module)) {
            continue;
        }
        visited.add(module);
        for (const name of module.namedExports.keys()) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            if (module === root || name !== "default") {
                names.add(name);
            }
        }
        for (let index = module.starRequests.length - 1; index >= 0; index--) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            pending.push(module.dependency(module.starRequests[index]));
        }
    }
    return { type: "normal", names: [...names] };
}
