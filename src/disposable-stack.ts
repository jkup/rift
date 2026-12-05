import {
    GuestObject,
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import { ResourceDisposal, type DisposableResource } from "./disposable-resource.js";
export { addDisposableResource } from "./disposable-resource.js";
import type { Location } from "./syntax.js";

export class GuestDisposableStack extends GuestObject {
    disposed = false;
    resources: DisposableResource[] = [];
}

export function addDisposalCallback(
    stack: GuestDisposableStack,
    value: Value,
    callback: Value,
    adopt: boolean,
    context: OperationContext,
    loc: Location,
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
    stack.resources.push({ receiver: UNDEFINED, method, kind: "sync" });
    return normal(adopt ? value : UNDEFINED);
}

export function disposeStack(
    stack: GuestDisposableStack,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (stack.disposed) {
        return normal();
    }
    stack.disposed = true;
    const resources = stack.resources;
    stack.resources = [];
    const disposal = new ResourceDisposal(resources, null);
    const result = disposal.advance(context, loc);
    if (result.kind !== "done") {
        throw new Error("synchronous stack requested async disposal");
    }
    return result.failure === null ? normal() : result.failure;
}

export function moveStack(
    stack: GuestDisposableStack,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const allocation = context.tick(loc);
    if (allocation.type === "throw") {
        return allocation;
    }
    // The method's Realm supplies the intrinsic, regardless of the receiver's
    // constructor, subclass, or any guest mutation of the global constructor.
    const moved = new GuestDisposableStack(context.realm.disposableStackPrototype);
    moved.resources = stack.resources;
    stack.resources = [];
    stack.disposed = true;
    return normal({ kind: "object", object: moved });
}
