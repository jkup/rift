import { errorCreationTrace } from "./error-trace.js";
import {
    GuestError,
    UNDEFINED,
    languageFailure,
    normal,
    type OperationContext,
    type ThrowCompletion,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import { intrinsicPromiseCapability, fatalPromiseCompletion } from "./promise.js";
import { wellKnownAsyncDispose, wellKnownDispose } from "./symbols.js";
import type { Location } from "./syntax.js";

export type DisposalKind = "sync" | "async";
export type DisposableResource = { receiver: Value; method: Value; kind: DisposalKind };

// ECMA-262 AddDisposableResource/GetDisposeMethod. Capture the list before
// invoking getters: user code can move or dispose the owning stack.
export function addDisposableResource(
    resources: DisposableResource[],
    value: Value,
    context: OperationContext,
    loc: Location,
    kind: DisposalKind = "sync",
): ValueCompletion {
    let receiver = value,
        method = UNDEFINED;
    if (value.kind === "null" || value.kind === "undefined") {
        if (kind === "sync") {
            return normal(value);
        }
        receiver = UNDEFINED;
    } else {
        const result = getDisposeMethod(value, kind, context, loc);
        if (result.type === "throw") {
            return result;
        }
        if (result.value.kind === "undefined") {
            return languageFailure(context.realm, "TypeError", "resource is not disposable", loc);
        }
        method = result.value;
    }
    const allocation = context.tick(loc);
    if (allocation.type === "throw") {
        return allocation;
    }
    resources.push({ receiver, method, kind });
    return normal(value);
}

function getDisposeMethod(
    value: Value,
    kind: DisposalKind,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (value.kind !== "object") {
        return languageFailure(context.realm, "TypeError", "resource must be an object", loc);
    }
    const key = kind === "async" ? wellKnownAsyncDispose : wellKnownDispose;
    const found = value.object.internalGet(key, value, context, loc);
    if (found.type === "throw") {
        return found;
    }
    const method = found.value;
    if (method.kind === "null" || method.kind === "undefined") {
        if (kind === "sync") {
            return normal();
        }
        const fallback = getDisposeMethod(value, "sync", context, loc);
        return fallback.type === "throw" || fallback.value.kind === "undefined"
            ? fallback
            : normal(asyncDisposeFromSync(fallback.value, context));
    }
    if (method.kind !== "object" || method.object.callable === null) {
        return languageFailure(context.realm, "TypeError", "disposal method is not callable", loc);
    }
    return normal(method);
}

function asyncDisposeFromSync(method: Value, context: OperationContext): Value {
    const wrapper = context.realm.createBuiltin("", 0, (receiver, _args, active, loc) => {
        const capability = intrinsicPromiseCapability(active.realm);
        const result = active.call(method, receiver, [], loc);
        if (result.type === "throw" && fatalPromiseCompletion(result)) {
            return result;
        }
        // A synchronous disposer may return a thenable; its return value is
        // deliberately discarded. Only a thrown guest value rejects the wrapper.
        const settled = active.call(
            result.type === "throw" ? capability.reject : capability.resolve,
            UNDEFINED,
            [result.type === "throw" ? result.value : UNDEFINED],
            loc,
        );
        return settled.type === "throw" ? settled : normal(capability.promise);
    });
    return { kind: "object", object: wrapper };
}

function suppressDisposalError(
    error: ThrowCompletion,
    suppressed: ThrowCompletion,
    context: OperationContext,
    loc: Location,
): ThrowCompletion {
    // DisposeResources allocates the intrinsic directly, without calling the
    // global constructor or inherited setters.
    const object = new GuestError(
        context.realm.getErrorPrototype("SuppressedError"),
        errorCreationTrace("SuppressedError", loc),
    );
    object.bootstrapDefine("error", {
        value: error.value,
        writable: true,
        enumerable: false,
        configurable: true,
    });
    object.bootstrapDefine("suppressed", {
        value: suppressed.value,
        writable: true,
        enumerable: false,
        configurable: true,
    });
    return {
        type: "throw",
        value: { kind: "object", object },
        origin: { kind: "engine-diagnostic" },
        diagnostic: { phase: "runtime", name: "SuppressedError", message: "disposal failed", loc },
    };
}

export type ResourceDisposalStep =
    | { kind: "await"; value: Value }
    | { kind: "done"; failure: ThrowCompletion | null };

// DisposeResources is resumable so the execution engine can use its ordinary
// await machinery. The caller retains its normal/return/break/continue record;
// only a disposal failure replaces that record.
export class ResourceDisposal {
    private index: number;
    private needsAwait = false;
    private hasAwaited = false;
    private awaiting: "none" | "gap" | "method" | "tail" = "none";
    private done = false;
    constructor(
        private readonly resources: DisposableResource[],
        private failure: ThrowCompletion | null,
    ) {
        this.index = resources.length - 1;
        this.done = failure !== null && fatalPromiseCompletion(failure);
    }
    advance(context: OperationContext, loc: Location): ResourceDisposalStep {
        if (this.awaiting !== "none") {
            throw new Error("disposal await has not resumed");
        }
        while (!this.done && this.index >= 0) {
            const resource = this.resources[this.index];
            if (resource.kind === "sync" && this.needsAwait && !this.hasAwaited) {
                this.needsAwait = false;
                this.awaiting = "gap";
                return { kind: "await", value: UNDEFINED };
            }
            this.index--;
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                this.failure = tick;
                this.done = true;
                break;
            }
            if (resource.method.kind === "undefined") {
                this.needsAwait = true;
                continue;
            }
            const result = context.call(resource.method, resource.receiver, [], loc);
            if (result.type === "throw") {
                this.acceptFailure(result, context, loc);
            } else if (resource.kind === "async") {
                this.awaiting = "method";
                return { kind: "await", value: result.value };
            }
        }
        if (!this.done && this.needsAwait && !this.hasAwaited) {
            this.needsAwait = false;
            this.awaiting = "tail";
            return { kind: "await", value: UNDEFINED };
        }
        this.done = true;
        return { kind: "done", failure: this.failure };
    }
    resume(result: ValueCompletion, context: OperationContext, loc: Location): void {
        if (this.awaiting === "none" || this.done) {
            throw new Error("disposal has no pending await");
        }
        if (this.awaiting === "method") {
            this.hasAwaited = true;
        }
        this.awaiting = "none";
        if (result.type === "throw") {
            this.acceptFailure(result, context, loc);
        }
    }
    private acceptFailure(error: ThrowCompletion, context: OperationContext, loc: Location): void {
        if (fatalPromiseCompletion(error)) {
            // Engine stops remain uncatchable and must not run more guest cleanup.
            this.failure = error;
            this.done = true;
        } else {
            this.failure =
                this.failure === null
                    ? error
                    : suppressDisposalError(error, this.failure, context, loc);
        }
    }
}

export function addDisposalCallback(
    resources: DisposableResource[],
    value: Value,
    callback: Value,
    adopt: boolean,
    context: OperationContext,
    loc: Location,
    kind: DisposalKind = "sync",
): ValueCompletion {
    if (callback.kind !== "object" || callback.object.callable === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "disposal callback must be callable",
            loc,
        );
    }
    const allocation = context.tick(loc);
    if (allocation.type === "throw") {
        return allocation;
    }
    let method = callback;
    if (adopt) {
        const wrapper = context.realm.createBuiltin(
            "",
            0,
            (_receiver, _args, innerContext, innerLoc) =>
                innerContext.call(callback, UNDEFINED, [value], innerLoc),
        );
        method = { kind: "object", object: wrapper };
    }
    resources.push({ receiver: UNDEFINED, method, kind });
    return normal(adopt ? value : UNDEFINED);
}
