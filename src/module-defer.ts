import type { ModuleLinkRecord } from "./module-link-record.js";
import { SyntheticModuleRecord } from "./synthetic-module.js";
import {
    languageFailure,
    normal,
    type OperationContext,
    type ThrowCompletion,
    type ValueCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

type Dependencies = { type: "normal"; modules: ModuleLinkRecord[] } | ThrowCompletion;

// GatherAsynchronousTransitiveDependencies and ReadyForSyncExecution walk the
// same graph. Stop at the first asynchronous or in-progress module on each path.
// In a cycle a completed member can still have a pending cycle root.
// https://tc39.es/proposal-defer-import-eval/
export function gatherAsyncDependencies(
    root: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
    forSyncAccess = false,
): Dependencies {
    const modules: ModuleLinkRecord[] = [];
    const seen = new Set<ModuleLinkRecord>();
    const pending = [root];
    while (pending.length > 0) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const current = pending.pop()!;
        if (seen.has(current) || current.record instanceof SyntheticModuleRecord) {
            continue;
        }
        seen.add(current);
        const state = current.evaluation;
        const cycle = state.cycleRoot ?? current;
        if (cycle.evaluation.status === "evaluated") {
            // A rejected top-level await must reject a later deferred import.
            // Sync access can rethrow the settled result without waiting.
            if (!forSyncAccess && current.syntax.hasTopLevelAwait && state.error !== null) {
                modules.push(current);
            }
            continue;
        }
        if (state.status !== "unevaluated" || current.syntax.hasTopLevelAwait) {
            modules.push(current);
            continue;
        }
        for (let index = current.syntax.requests.length - 1; index >= 0; index--) {
            if (current.syntax.requests[index].phase !== "source") {
                pending.push(current.dependency(index));
            }
        }
    }
    return { type: "normal", modules };
}

export function evaluationDependencies(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): Dependencies {
    const required = new Set<ModuleLinkRecord>();
    for (let index = 0; index < module.syntax.requests.length; index++) {
        const request = module.syntax.requests[index];
        if (request.phase === "source") {
            continue;
        }
        const target = module.dependency(index);
        if (request.phase !== "defer") {
            required.add(target);
            continue;
        }
        const gathered = gatherAsyncDependencies(target, context, loc);
        if (gathered.type === "throw") {
            return gathered;
        }
        for (const dependency of gathered.modules) {
            required.add(dependency);
        }
    }
    return { type: "normal", modules: [...required] };
}

export function checkSyncExecution(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const gathered = gatherAsyncDependencies(module, context, loc, true);
    if (gathered.type === "throw") {
        return gathered;
    }
    if (gathered.modules.length !== 0) {
        return languageFailure(
            context.realm,
            "TypeError",
            "module cannot execute synchronously",
            loc,
        );
    }
    return normal();
}
