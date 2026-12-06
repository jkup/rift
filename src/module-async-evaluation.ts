import { SyntheticModuleRecord } from "./synthetic-module.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import { GuestPromise, fatalPromiseCompletion } from "./promise.js";
import { guestThrow } from "./script-completion.js";
import {
    normal,
    UNDEFINED,
    type OperationContext,
    type ValueCompletion,
    type ThrowCompletion,
    type Value,
} from "./runtime.js";
import type { Location } from "./syntax.js";

export function executeLinkedBody(
    module: ModuleLinkRecord,
    context: OperationContext,
): ValueCompletion {
    if (!module.linked || context.executeModule === undefined) {
        throw new Error("linked module execution unavailable");
    }
    const record = module.record;
    return record instanceof SyntheticModuleRecord
        ? record.evaluate(context)
        : context.executeModule(record, module);
}

function completeModule(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const state = module.evaluation;
    state.status = "evaluated";
    state.asyncOrder = "done";
    return state.capability === null
        ? normal()
        : context.call(state.capability.resolve, UNDEFINED, [UNDEFINED], loc);
}

export function rejectAsyncModule(
    module: ModuleLinkRecord,
    error: ThrowCompletion,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = module.evaluation.bodyFailure?.source ?? module.evaluation.errorSource;
    const pending = [module];
    while (pending.length !== 0) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const current = pending.pop()!;
        const state = current.evaluation;
        if (state.status === "evaluated") {
            continue;
        }
        state.error = error;
        state.errorSource = source;
        state.status = "evaluated";
        state.asyncOrder = "done";
        if (state.capability !== null) {
            const rejected = context.call(state.capability.reject, UNDEFINED, [error.value], loc);
            if (rejected.type === "throw") {
                return rejected;
            }
        }
        for (let index = state.parents.length - 1; index >= 0; index--) {
            pending.push(state.parents[index]);
        }
    }
    return normal();
}

function availableAncestors(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): { type: "normal"; modules: ModuleLinkRecord[] } | ThrowCompletion {
    const available = new Set<ModuleLinkRecord>();
    const pending = [module];
    while (pending.length !== 0) {
        const current = pending.pop()!;
        for (const parent of current.evaluation.parents) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            const state = parent.evaluation;
            // A synchronous failure can leave an async parent evaluated before
            // its DFS component receives a cycle root.
            if (
                available.has(parent) ||
                state.error !== null ||
                state.cycleRoot!.evaluation.error !== null
            ) {
                continue;
            }
            state.pendingDependencies--;
            if (state.pendingDependencies === 0) {
                available.add(parent);
                if (!parent.syntax.hasTopLevelAwait) {
                    pending.push(parent);
                }
            }
        }
    }
    const modules = [...available];
    modules.sort((left: ModuleLinkRecord, right: ModuleLinkRecord): number => {
        const a = left.evaluation.asyncOrder;
        const b = right.evaluation.asyncOrder;
        if (typeof a !== "number" || typeof b !== "number") {
            throw new Error("invalid pending module order");
        }
        return a - b;
    });
    return { type: "normal", modules };
}

function fulfillAsyncModule(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (module.evaluation.status === "evaluated") {
        return normal();
    }
    const completed = completeModule(module, context, loc);
    if (completed.type === "throw") {
        return completed;
    }
    const available = availableAncestors(module, context, loc);
    if (available.type === "throw") {
        return available;
    }
    for (const parent of available.modules) {
        if (parent.evaluation.status === "evaluated") {
            continue;
        }
        if (parent.syntax.hasTopLevelAwait) {
            const started = executeAsyncModule(parent, context, loc);
            if (started.type === "throw") {
                return started;
            }
            continue;
        }
        const body = executeLinkedBody(parent, context);
        if (body.type === "throw" && fatalPromiseCompletion(body)) {
            return body;
        }
        const settled =
            body.type === "throw"
                ? rejectAsyncModule(parent, body, context, loc)
                : completeModule(parent, context, loc);
        if (settled.type === "throw") {
            return settled;
        }
    }
    return normal();
}

export function executeAsyncModule(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const body = executeLinkedBody(module, context);
    if (body.type === "throw") {
        return body;
    }
    if (body.value.kind !== "object" || !(body.value.object instanceof GuestPromise)) {
        throw new Error("async module body did not return its promise");
    }
    const promise: GuestPromise = body.value.object;
    const fulfilled = module.record.realm.createBuiltin(
        "",
        0,
        (
            _receiver: Value,
            _args: Value[],
            jobContext: OperationContext,
            jobLoc: Location,
        ): ValueCompletion => fulfillAsyncModule(module, jobContext, jobLoc),
    );
    const rejected = module.record.realm.createBuiltin(
        "",
        0,
        (
            _receiver: Value,
            args: Value[],
            jobContext: OperationContext,
            jobLoc: Location,
        ): ValueCompletion =>
            rejectAsyncModule(
                module,
                module.evaluation.bodyFailure?.completion ??
                    guestThrow(args[0] ?? UNDEFINED, jobLoc),
                jobContext,
                jobLoc,
            ),
    );
    return promise.then(
        null,
        { kind: "object", object: fulfilled },
        { kind: "object", object: rejected },
        context,
        loc,
    );
}
