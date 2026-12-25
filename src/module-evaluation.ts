import type { ScriptSourceSnapshot } from "./script-execution-types.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import { checkSyncExecution, evaluationDependencies } from "./module-defer.js";
import { executeLinkedBody, executeAsyncModule } from "./module-async-evaluation.js";
import { intrinsicPromiseCapability, fatalPromiseCompletion } from "./promise.js";
import {
    normal,
    UNDEFINED,
    type OperationContext,
    type ValueCompletion,
    type ThrowCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

type EvaluationFrame = {
    module: ModuleLinkRecord;
    index: number;
    next: number;
    waiting: ModuleLinkRecord | null;
    dependencies: ModuleLinkRecord[] | null;
};

class ModuleEvaluationWalk {
    private readonly frames: EvaluationFrame[] = [];
    private readonly component: ModuleLinkRecord[] = [];
    private index = 0;
    private errorSource: ScriptSourceSnapshot | null = null;
    constructor(
        private readonly context: OperationContext,
        private readonly loc: Location,
    ) {}

    private enter(module: ModuleLinkRecord): void {
        if (!module.linked || module.evaluation.status !== "unevaluated") {
            throw new Error("invalid module evaluation entry");
        }
        const state = module.evaluation;
        state.status = "evaluating";
        state.ancestor = this.index;
        state.pendingDependencies = 0;
        this.frames.push({ module, index: this.index, next: 0, waiting: null, dependencies: null });
        this.index++;
        this.component.push(module);
    }

    private dependency(module: ModuleLinkRecord, dependency: ModuleLinkRecord): ValueCompletion {
        const state = module.evaluation;
        let required = dependency;
        if (required.evaluation.status === "evaluating") {
            state.ancestor = Math.min(state.ancestor, required.evaluation.ancestor);
        } else {
            if (required.evaluation.error !== null) {
                this.errorSource = required.evaluation.errorSource;
                return required.evaluation.error;
            }
            required = required.evaluation.cycleRoot!;
            if (required.evaluation.error !== null) {
                this.errorSource = required.evaluation.errorSource;
                return required.evaluation.error;
            }
        }
        if (typeof required.evaluation.asyncOrder === "number") {
            state.pendingDependencies++;
            required.evaluation.parents.push(module);
        }
        return normal();
    }

    private finish(frame: EvaluationFrame): ValueCompletion {
        const module = frame.module;
        const state = module.evaluation;
        if (module.syntax.hasTopLevelAwait || state.pendingDependencies > 0) {
            state.asyncOrder = module.record.realm.modules.nextAsyncOrder();
            if (state.pendingDependencies === 0) {
                const started = executeAsyncModule(module, this.context, this.loc);
                if (started.type === "throw") {
                    this.errorSource = state.bodyFailure?.source ?? null;
                    return started;
                }
            }
        } else {
            const executed = executeLinkedBody(module, this.context);
            if (executed.type === "throw") {
                this.errorSource = state.bodyFailure?.source ?? null;
                return executed;
            }
        }
        if (state.ancestor === frame.index) {
            while (this.component.length !== 0) {
                const member = this.component.pop()!;
                member.evaluation.status =
                    member.evaluation.asyncOrder === null ? "evaluated" : "evaluating-async";
                member.evaluation.cycleRoot = module;
                if (member === module) {
                    break;
                }
            }
        }
        this.frames.pop();
        return normal();
    }

    private advance(frame: EvaluationFrame): ValueCompletion {
        if (frame.waiting !== null) {
            const connected = this.dependency(frame.module, frame.waiting);
            frame.waiting = null;
            return connected;
        }
        if (frame.dependencies === null && frame.module.syntax.deferredRequests.size > 0) {
            const list = evaluationDependencies(frame.module, this.context, this.loc);
            if (list.type === "throw") {
                return list;
            }
            frame.dependencies = list.modules;
        }
        const length =
            frame.dependencies === null
                ? frame.module.syntax.requests.length
                : frame.dependencies.length;
        if (frame.next === length) {
            return this.finish(frame);
        }
        const dependency =
            frame.dependencies === null
                ? frame.module.dependency(frame.next)
                : frame.dependencies[frame.next];
        frame.next++;
        if (dependency.evaluation.status === "unevaluated") {
            frame.waiting = dependency;
            this.enter(dependency);
            return normal();
        }
        return this.dependency(frame.module, dependency);
    }

    run(root: ModuleLinkRecord): ValueCompletion {
        this.enter(root);
        while (this.frames.length !== 0) {
            const tick = this.context.tick(this.loc);
            const result =
                tick.type === "throw" ? tick : this.advance(this.frames[this.frames.length - 1]);
            if (result.type === "throw") {
                for (const module of this.component) {
                    module.evaluation.status = "evaluated";
                    module.evaluation.error = result;
                    module.evaluation.errorSource = this.errorSource;
                }
                return result;
            }
        }
        return normal();
    }
}

export function settledModuleResult(
    module: ModuleLinkRecord,
    context: OperationContext,
): ValueCompletion {
    const root = module.evaluation.cycleRoot ?? module;
    const state = root.evaluation;
    if (state.status !== "evaluated") {
        throw new Error("module evaluation has not settled");
    }
    if (state.error === null) {
        return normal();
    }
    // A cached throw still belongs to the module that failed, even if another
    // Script or session is now reading the deferred namespace.
    if (context.restoreModuleError !== undefined) {
        context.restoreModuleError(state.error, state.errorSource);
    }
    return state.error;
}

export function evaluateModuleSync(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const root = module.evaluation.cycleRoot ?? module;
    if (root.evaluation.status === "evaluated") {
        return settledModuleResult(root, context);
    }
    const ready = checkSyncExecution(module, context, loc);
    if (ready.type === "throw") {
        return ready;
    }
    // A deferred namespace access can synchronously enter another module,
    // which in turn can read another deferred namespace.
    if (context.enterObjectOperation === undefined || context.leaveObjectOperation === undefined) {
        throw new Error("module evaluation depth tracking unavailable");
    }
    const entered = context.enterObjectOperation(loc);
    if (entered.type === "throw") {
        return entered;
    }
    const result = evaluateLinkedModuleGraph(module, context, loc);
    context.leaveObjectOperation();
    if (result.type === "throw") {
        return result;
    }
    return settledModuleResult(module, context);
}

export function evaluateLinkedModuleGraph(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    let root = module;
    if (root.evaluation.status === "evaluating") {
        throw new Error("module evaluation already active");
    }
    if (root.evaluation.cycleRoot !== null) {
        root = root.evaluation.cycleRoot;
    }
    const state = root.evaluation;
    if (state.error !== null && fatalPromiseCompletion(state.error)) {
        return settledModuleResult(root, context);
    }
    if (state.capability !== null) {
        return normal(state.capability.promise);
    }
    const capability = intrinsicPromiseCapability(root.record.realm);
    state.capability = capability;
    let failure: ThrowCompletion | null = state.error;
    if (state.status === "unevaluated") {
        const evaluated = new ModuleEvaluationWalk(context, loc).run(root);
        if (evaluated.type === "throw") {
            failure = evaluated;
        }
    }
    if (failure !== null && fatalPromiseCompletion(failure)) {
        return settledModuleResult(root, context);
    }
    if (failure !== null || state.status === "evaluated") {
        const settled = context.call(
            failure === null ? capability.resolve : capability.reject,
            UNDEFINED,
            [failure === null ? UNDEFINED : failure.value],
            loc,
        );
        if (settled.type === "throw") {
            return settled;
        }
    }
    return normal(capability.promise);
}
