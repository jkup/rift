import type { Location } from "./syntax.js";
import {
    truthy,
    type GuestObject,
    type PrototypeCompletion,
    type InternalBooleanCompletion,
    type OperationContext,
} from "./runtime.js";
import { absentTrap, callProxyTrap, proxyFailure, type ProxyTrap } from "./proxy-state.js";

export function proxyGetPrototype(
    trap: ProxyTrap,
    context: OperationContext,
    loc: Location,
): PrototypeCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalGetPrototypeOf(context, loc);
    }
    const result = callProxyTrap(trap, [], context, loc);
    if (result.type === "throw") {
        return result;
    }
    if (result.value.kind !== "object" && result.value.kind !== "null") {
        return proxyFailure(context, loc);
    }
    const prototype = result.value.kind === "object" ? result.value.object : null;
    const checked = checkPrototype(trap, prototype, context, loc);
    return checked.type === "throw" ? checked : { type: "normal", value: prototype };
}
export function proxySetPrototype(
    trap: ProxyTrap,
    prototype: GuestObject | null,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalSetPrototypeOf(prototype, context, loc);
    }
    const result = callProxyTrap(
        trap,
        [prototype === null ? { kind: "null" } : { kind: "object", object: prototype }],
        context,
        loc,
    );
    if (result.type === "throw") {
        return result;
    }
    return truthy(result.value)
        ? checkPrototype(trap, prototype, context, loc)
        : { type: "normal", value: false };
}
function checkPrototype(
    trap: ProxyTrap,
    prototype: GuestObject | null,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    const extensible = trap.target.internalIsExtensible(context, loc);
    if (extensible.type === "throw") {
        return extensible;
    }
    if (!extensible.value) {
        const actual = trap.target.internalGetPrototypeOf(context, loc);
        if (actual.type === "throw") {
            return actual;
        }
        if (actual.value !== prototype) {
            return proxyFailure(context, loc);
        }
    }
    return { type: "normal", value: true };
}
export function proxyIsExtensible(
    trap: ProxyTrap,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalIsExtensible(context, loc);
    }
    const result = callProxyTrap(trap, [], context, loc);
    if (result.type === "throw") {
        return result;
    }
    const actual = trap.target.internalIsExtensible(context, loc);
    if (actual.type === "throw") {
        return actual;
    }
    return truthy(result.value) === actual.value ? actual : proxyFailure(context, loc);
}
export function proxyPreventExtensions(
    trap: ProxyTrap,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalPreventExtensions(context, loc);
    }
    const result = callProxyTrap(trap, [], context, loc);
    if (result.type === "throw") {
        return result;
    }
    if (truthy(result.value)) {
        const extensible = trap.target.internalIsExtensible(context, loc);
        if (extensible.type === "throw") {
            return extensible;
        }
        if (extensible.value) {
            return proxyFailure(context, loc);
        }
    }
    return { type: "normal", value: truthy(result.value) };
}
