import type { Location } from "./syntax.js";
import { arrayFromList } from "./array-create.js";
import {
    type GuestObject,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "./runtime.js";
import {
    ProxyState,
    absentTrap,
    callProxyTrap,
    proxyFailure,
    enterProxyOperation,
    leaveProxyOperation,
} from "./proxy-state.js";

export function proxyCall(
    state: ProxyState,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const budget = enterProxyOperation(context, loc);
    if (budget.type === "throw") {
        return budget;
    }
    try {
        const found = state.trap("apply", context, loc);
        if (found.type === "throw") {
            return found;
        }
        const trap = found.value;
        if (absentTrap(trap)) {
            return context.call({ kind: "object", object: trap.target }, receiver, args, loc);
        }
        const list = arrayFromList(args, context, loc);
        return list.type === "throw"
            ? list
            : callProxyTrap(trap, [receiver, list.value], context, loc);
    } finally {
        leaveProxyOperation(context);
    }
}
export function proxyConstruct(
    state: ProxyState,
    args: Value[],
    newTarget: GuestObject,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const budget = enterProxyOperation(context, loc);
    if (budget.type === "throw") {
        return budget;
    }
    try {
        const found = state.trap("construct", context, loc);
        if (found.type === "throw") {
            return found;
        }
        const trap = found.value;
        if (context.construct === undefined) {
            throw new Error("Proxy construction unavailable");
        }
        if (absentTrap(trap)) {
            return context.construct(
                { kind: "object", object: trap.target },
                args,
                { kind: "object", object: newTarget },
                loc,
            );
        }
        const list = arrayFromList(args, context, loc);
        if (list.type === "throw") {
            return list;
        }
        const result = callProxyTrap(
            trap,
            [list.value, { kind: "object", object: newTarget }],
            context,
            loc,
        );
        return result.type === "throw" || result.value.kind === "object"
            ? result
            : proxyFailure(context, loc, "Proxy construct must return an object");
    } finally {
        leaveProxyOperation(context);
    }
}
