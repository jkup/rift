import {
    GuestObject,
    UNDEFINED,
    normal,
    languageFailure,
    type OperationContext,
    type ThrowCompletion,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import {
    intrinsicPromiseCapability,
    promiseResolve,
    GuestPromise,
    fatalPromiseCompletion,
    type PromiseCapability,
} from "./promise.js";
import { ResourceDisposal, type DisposableResource } from "./disposable-resource.js";
import { guestThrow } from "./script-completion.js";
import type { Location } from "./syntax.js";

export class GuestAsyncDisposableStack extends GuestObject {
    disposed = false;
    resources: DisposableResource[] = [];
}

function settleDisposal(
    capability: PromiseCapability,
    failure: ThrowCompletion | null,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (failure !== null && fatalPromiseCompletion(failure)) {
        return failure;
    }
    return context.call(
        failure === null ? capability.resolve : capability.reject,
        UNDEFINED,
        [failure === null ? UNDEFINED : failure.value],
        loc,
    );
}

// Use intrinsic PromiseResolve and PerformPromiseThen, never a guest `.then`
// property. The disposal state resumes only after its requested Await settles.
function continueDisposal(
    disposal: ResourceDisposal,
    capability: PromiseCapability,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    while (true) {
        const step = disposal.advance(context, loc);
        if (step.kind === "done") {
            return settleDisposal(capability, step.failure, context, loc);
        }
        const constructor = context.realm.promiseConstructor;
        if (constructor === null) {
            throw new Error("Promise intrinsic unavailable");
        }
        const wrapped = promiseResolve(
            { kind: "object", object: constructor },
            step.value,
            context,
            loc,
        );
        if (wrapped.type === "throw") {
            disposal.resume(wrapped, context, loc);
            continue;
        }
        if (wrapped.value.kind !== "object" || !(wrapped.value.object instanceof GuestPromise)) {
            throw new Error("intrinsic Promise required for disposal");
        }
        const fulfilled = context.realm.createBuiltin(
            "",
            1,
            (_receiver, _args, active, site): ValueCompletion => {
                disposal.resume(normal(), active, site);
                return continueDisposal(disposal, capability, active, site);
            },
        );
        const rejected = context.realm.createBuiltin(
            "",
            1,
            (_receiver, args, active, site): ValueCompletion => {
                const failure = guestThrow(args.length === 0 ? UNDEFINED : args[0], site);
                disposal.resume(failure, active, site);
                return continueDisposal(disposal, capability, active, site);
            },
        );
        return wrapped.value.object.then(
            null,
            { kind: "object", object: fulfilled },
            { kind: "object", object: rejected },
            context,
            loc,
        );
    }
}

export function disposeAsyncStack(
    receiver: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const capability = intrinsicPromiseCapability(context.realm);
    let result: ValueCompletion;
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestAsyncDisposableStack)) {
        result = settleDisposal(
            capability,
            languageFailure(
                context.realm,
                "TypeError",
                "receiver is not an AsyncDisposableStack",
                loc,
            ),
            context,
            loc,
        );
    } else if (receiver.object.disposed) {
        result = settleDisposal(capability, null, context, loc);
    } else {
        const stack = receiver.object;
        stack.disposed = true;
        const resources = stack.resources;
        stack.resources = [];
        result = continueDisposal(new ResourceDisposal(resources, null), capability, context, loc);
    }
    return result.type === "throw" ? result : normal(capability.promise);
}

export function moveAsyncStack(
    stack: GuestAsyncDisposableStack,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const allocation = context.tick(loc);
    if (allocation.type === "throw") {
        return allocation;
    }
    const moved = new GuestAsyncDisposableStack(context.realm.asyncDisposableStackPrototype);
    moved.resources = stack.resources;
    stack.resources = [];
    stack.disposed = true;
    return normal({ kind: "object", object: moved });
}
