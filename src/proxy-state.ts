import type { Realm } from "./realm.js";
import type { Location } from "./syntax.js";
import {
    languageFailure,
    UNDEFINED,
    type PropertyKey,
    type GuestObject,
    type OperationContext,
    type ThrowCompletion,
    type Value,
    type ValueCompletion,
} from "./runtime.js";

export type ProxyCallable = {
    readonly kind: "proxy";
    readonly realm: Realm;
    readonly state: ProxyState;
};
export type ProxyTrap = {
    readonly target: GuestObject;
    readonly handler: GuestObject;
    readonly method: Value;
};
export type ProxyTrapCompletion = { type: "normal"; value: ProxyTrap } | ThrowCompletion;

export class ProxyState {
    private target: GuestObject | null;
    private handler: GuestObject | null;
    constructor(target: GuestObject, handler: GuestObject) {
        this.target = target;
        this.handler = handler;
    }
    revoke(): void {
        this.target = null;
        this.handler = null;
    }
    readTarget(
        context: OperationContext,
        loc: Location,
    ): { type: "normal"; value: GuestObject } | ThrowCompletion {
        return this.target === null
            ? proxyFailure(context, loc, "revoked Proxy")
            : { type: "normal", value: this.target };
    }
    trap(name: string, context: OperationContext, loc: Location): ProxyTrapCompletion {
        const target = this.target,
            handler = this.handler;
        if (target === null || handler === null) {
            return proxyFailure(context, loc, "revoked Proxy");
        }
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
        const read = handler.internalGet(name, { kind: "object", object: handler }, context, loc);
        if (read.type === "throw") {
            return read;
        }
        const method = read.value;
        if (method.kind === "undefined" || method.kind === "null") {
            return { type: "normal", value: { target, handler, method: UNDEFINED } };
        }
        if (method.kind !== "object" || method.object.callable === null) {
            return proxyFailure(context, loc, "Proxy trap is not callable");
        }
        // These captured slots survive revocation during the handler's getter.
        return { type: "normal", value: { target, handler, method } };
    }
}
export function proxyFailure(
    context: OperationContext,
    loc: Location,
    message = "Proxy invariant violated",
): ThrowCompletion {
    return languageFailure(context.realm, "TypeError", message, loc);
}
export function callProxyTrap(
    trap: ProxyTrap,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    return context.call(
        trap.method,
        { kind: "object", object: trap.handler },
        [{ kind: "object", object: trap.target }, ...args],
        loc,
    );
}
export function enterProxyOperation(context: OperationContext, loc: Location): ValueCompletion {
    if (context.enterObjectOperation === undefined) {
        throw new Error("Proxy operation requires an execution budget");
    }
    return context.enterObjectOperation(loc);
}
export function leaveProxyOperation(context: OperationContext): void {
    if (context.leaveObjectOperation === undefined) {
        throw new Error("Proxy operation requires an execution budget");
    }
    context.leaveObjectOperation();
}
export function proxyKey(key: PropertyKey): Value {
    return typeof key === "string"
        ? { kind: "string", value: key }
        : { kind: "symbol", value: key };
}
export function absentTrap(trap: ProxyTrap): boolean {
    return trap.method.kind === "undefined";
}
