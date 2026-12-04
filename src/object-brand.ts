import { GuestArray } from "./array-object.js";
import { GuestProxy } from "./proxy-object.js";
import type { Realm } from "./realm.js";
import type { Location } from "./syntax.js";
import type {
    GuestObject,
    Value,
    OperationContext,
    InternalBooleanCompletion,
    ThrowCompletion,
} from "./runtime.js";

export function isGuestArray(
    value: Value,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (value.kind !== "object") {
        return { type: "normal", value: false };
    }
    let object = value.object;
    while (object instanceof GuestProxy) {
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
        const target = object.proxyState.readTarget(context, loc);
        if (target.type === "throw") {
            return target;
        }
        object = target.value;
    }
    return { type: "normal", value: object instanceof GuestArray };
}
export function getFunctionRealm(
    object: GuestObject,
    context: OperationContext,
    loc: Location,
): { type: "normal"; value: Realm } | ThrowCompletion {
    while (true) {
        const callable = object.callable;
        if (callable === null) {
            throw new Error("function Realm requires a callable");
        }
        if (callable.kind === "bound") {
            object = callable.target;
        } else if (callable.kind === "proxy") {
            const target = callable.state.readTarget(context, loc);
            if (target.type === "throw") {
                return target;
            }
            object = target.value;
        } else {
            return { type: "normal", value: callable.realm };
        }
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
    }
}
