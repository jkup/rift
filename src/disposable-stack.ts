import { GuestObject, normal, type OperationContext, type ValueCompletion } from "./runtime.js";
import { ResourceDisposal, type DisposableResource } from "./disposable-resource.js";
export { addDisposableResource, addDisposalCallback } from "./disposable-resource.js";
import type { Location } from "./syntax.js";

export class GuestDisposableStack extends GuestObject {
    disposed = false;
    resources: DisposableResource[] = [];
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
