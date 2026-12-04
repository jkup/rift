import type { Location } from "./syntax.js";
import { lengthOfArrayLike } from "./array-like.js";
import { numberToString } from "./conversion.js";
import type {
    GuestObject,
    PropertyKeysCompletion,
    PropertyKey,
    OperationContext,
    InternalBooleanCompletion,
} from "./runtime.js";
import { absentTrap, callProxyTrap, proxyFailure, type ProxyTrap } from "./proxy-state.js";

function propertyKeyList(
    object: GuestObject,
    context: OperationContext,
    loc: Location,
): PropertyKeysCompletion {
    const length = lengthOfArrayLike(object, context, loc);
    if (length.type === "throw") {
        return length;
    }
    const keys: PropertyKey[] = [];
    for (let i = 0; i < length.value; i++) {
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
        const entry = object.internalGet(
            numberToString(i),
            { kind: "object", object },
            context,
            loc,
        );
        if (entry.type === "throw") {
            return entry;
        }
        if (entry.value.kind !== "string" && entry.value.kind !== "symbol") {
            return proxyFailure(context, loc, "Proxy ownKeys requires property keys");
        }
        keys.push(entry.value.value);
    }
    return { type: "normal", value: keys };
}
export function proxyOwnKeys(
    trap: ProxyTrap,
    context: OperationContext,
    loc: Location,
): PropertyKeysCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalOwnPropertyKeys(context, loc);
    }
    const result = callProxyTrap(trap, [], context, loc);
    if (result.type === "throw") {
        return result;
    }
    if (result.value.kind !== "object") {
        return proxyFailure(context, loc);
    }
    const list = propertyKeyList(result.value.object, context, loc);
    if (list.type === "throw") {
        return list;
    }
    const remaining = new Set<PropertyKey>();
    for (const key of list.value) {
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
        if (remaining.has(key)) {
            return proxyFailure(context, loc, "duplicate Proxy ownKeys entry");
        }
        remaining.add(key);
    }
    const extensible = trap.target.internalIsExtensible(context, loc);
    if (extensible.type === "throw") {
        return extensible;
    }
    const targetKeys = trap.target.internalOwnPropertyKeys(context, loc);
    if (targetKeys.type === "throw") {
        return targetKeys;
    }
    const checked = checkKeys(
        trap.target,
        targetKeys.value,
        remaining,
        extensible.value,
        context,
        loc,
    );
    return checked.type === "throw" ? checked : list;
}
function checkKeys(
    target: GuestObject,
    keys: PropertyKey[],
    remaining: Set<PropertyKey>,
    extensible: boolean,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    const fixed: PropertyKey[] = [],
        configurable: PropertyKey[] = [];
    for (const key of keys) {
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
        const own = target.internalGetOwnProperty(key, context, loc);
        if (own.type === "throw") {
            return own;
        }
        (own.value !== undefined && !own.value.configurable ? fixed : configurable).push(key);
    }
    for (const key of fixed) {
        if (!remaining.delete(key)) {
            return proxyFailure(context, loc);
        }
    }
    if (extensible) {
        return { type: "normal", value: true };
    }
    for (const key of configurable) {
        if (!remaining.delete(key)) {
            return proxyFailure(context, loc);
        }
    }
    return remaining.size === 0 ? { type: "normal", value: true } : proxyFailure(context, loc);
}
