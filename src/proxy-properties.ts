import type { Location } from "./syntax.js";
import {
    sameValue,
    truthy,
    type Value,
    type ValueCompletion,
    type InternalBooleanCompletion,
    type PropertyKey,
    type OperationContext,
} from "./runtime.js";
import {
    absentTrap,
    callProxyTrap,
    proxyFailure,
    proxyKey,
    type ProxyTrap,
} from "./proxy-state.js";

export function proxyGet(
    trap: ProxyTrap,
    key: PropertyKey,
    receiver: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalGet(key, receiver, context, loc);
    }
    const result = callProxyTrap(trap, [proxyKey(key), receiver], context, loc);
    if (result.type === "throw") {
        return result;
    }
    const own = trap.target.internalGetOwnProperty(key, context, loc);
    if (own.type === "throw") {
        return own;
    }
    const descriptor = own.value;
    if (descriptor !== undefined && !descriptor.configurable) {
        if (
            descriptor.kind === "data" &&
            !descriptor.writable &&
            !sameValue(result.value, descriptor.value)
        ) {
            return proxyFailure(context, loc);
        }
        if (
            descriptor.kind === "accessor" &&
            descriptor.get.kind === "undefined" &&
            result.value.kind !== "undefined"
        ) {
            return proxyFailure(context, loc);
        }
    }
    return result;
}
export function proxySet(
    trap: ProxyTrap,
    key: PropertyKey,
    value: Value,
    receiver: Value,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalSet(key, value, receiver, context, loc);
    }
    const result = callProxyTrap(trap, [proxyKey(key), value, receiver], context, loc);
    if (result.type === "throw") {
        return result;
    }
    if (!truthy(result.value)) {
        return { type: "normal", value: false };
    }
    const own = trap.target.internalGetOwnProperty(key, context, loc);
    if (own.type === "throw") {
        return own;
    }
    const descriptor = own.value;
    if (descriptor !== undefined && !descriptor.configurable) {
        if (
            descriptor.kind === "data" &&
            !descriptor.writable &&
            !sameValue(value, descriptor.value)
        ) {
            return proxyFailure(context, loc);
        }
        if (descriptor.kind === "accessor" && descriptor.set.kind === "undefined") {
            return proxyFailure(context, loc);
        }
    }
    return { type: "normal", value: true };
}
export function proxyHas(
    trap: ProxyTrap,
    key: PropertyKey,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalHasProperty(key, loc, context);
    }
    const result = callProxyTrap(trap, [proxyKey(key)], context, loc);
    if (result.type === "throw") {
        return result;
    }
    if (truthy(result.value)) {
        return { type: "normal", value: true };
    }
    const hidden = checkHiddenProperty(trap, key, context, loc);
    return hidden.type === "throw" ? hidden : { type: "normal", value: false };
}
export function proxyDelete(
    trap: ProxyTrap,
    key: PropertyKey,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalDelete(key, context, loc);
    }
    const result = callProxyTrap(trap, [proxyKey(key)], context, loc);
    if (result.type === "throw") {
        return result;
    }
    if (!truthy(result.value)) {
        return { type: "normal", value: false };
    }
    return checkHiddenProperty(trap, key, context, loc);
}
export function checkHiddenProperty(
    trap: ProxyTrap,
    key: PropertyKey,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    const own = trap.target.internalGetOwnProperty(key, context, loc);
    if (own.type === "throw") {
        return own;
    }
    if (own.value !== undefined) {
        if (!own.value.configurable) {
            return proxyFailure(context, loc);
        }
        const extensible = trap.target.internalIsExtensible(context, loc);
        if (extensible.type === "throw") {
            return extensible;
        }
        if (!extensible.value) {
            return proxyFailure(context, loc);
        }
    }
    return { type: "normal", value: true };
}
