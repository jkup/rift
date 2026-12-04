import type { Location } from "./syntax.js";
import { toDescriptor } from "./builtins/object-descriptors.js";
import { validatePropertyDescriptor } from "./property-descriptor.js";
import {
    truthy,
    normal,
    type PropertyKey,
    type DescriptorCompletion,
    type PropertyDescriptorUpdate,
    type InternalBooleanCompletion,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import {
    absentTrap,
    callProxyTrap,
    proxyFailure,
    proxyKey,
    type ProxyTrap,
} from "./proxy-state.js";

export function proxyGetOwnProperty(
    trap: ProxyTrap,
    key: PropertyKey,
    context: OperationContext,
    loc: Location,
): DescriptorCompletion {
    if (absentTrap(trap)) {
        return trap.target.internalGetOwnProperty(key, context, loc);
    }
    const result = callProxyTrap(trap, [proxyKey(key)], context, loc);
    if (result.type === "throw") {
        return result;
    }
    if (result.value.kind !== "object" && result.value.kind !== "undefined") {
        return proxyFailure(context, loc);
    }
    const own = trap.target.internalGetOwnProperty(key, context, loc);
    if (own.type === "throw") {
        return own;
    }
    const target = own.value;
    if (result.value.kind === "undefined") {
        if (target === undefined) {
            return { type: "normal", value: undefined };
        }
        if (!target.configurable) {
            return proxyFailure(context, loc);
        }
        const extensible = trap.target.internalIsExtensible(context, loc);
        if (extensible.type === "throw") {
            return extensible;
        }
        return extensible.value ? { type: "normal", value: undefined } : proxyFailure(context, loc);
    }
    const extensible = trap.target.internalIsExtensible(context, loc);
    if (extensible.type === "throw") {
        return extensible;
    }
    const converted = toDescriptor(result.value, context, loc);
    if (converted.type === "throw") {
        return converted;
    }
    const complete = validatePropertyDescriptor(undefined, true, converted.value);
    if (!complete.valid) {
        throw new Error("fresh descriptor completion failed");
    }
    const descriptor = complete.descriptor;
    if (!validatePropertyDescriptor(target, extensible.value, descriptor).valid) {
        return proxyFailure(context, loc);
    }
    if (!descriptor.configurable) {
        if (target === undefined || target.configurable) {
            return proxyFailure(context, loc);
        }
        if (
            descriptor.kind === "data" &&
            !descriptor.writable &&
            target.kind === "data" &&
            target.writable
        ) {
            return proxyFailure(context, loc);
        }
    }
    return { type: "normal", value: descriptor };
}
export function proxyDefineProperty(
    trap: ProxyTrap,
    key: PropertyKey,
    descriptor: PropertyDescriptorUpdate,
    context: OperationContext,
    loc: Location,
): InternalBooleanCompletion {
    if (absentTrap(trap)) {
        return trap.target.defineOwnProperty(key, descriptor, context, loc);
    }
    const object = descriptorUpdateObject(descriptor, context, loc);
    if (object.type === "throw") {
        return object;
    }
    const result = callProxyTrap(trap, [proxyKey(key), object.value], context, loc);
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
    const extensible = trap.target.internalIsExtensible(context, loc);
    if (extensible.type === "throw") {
        return extensible;
    }
    const target = own.value;
    if (target === undefined) {
        if (!extensible.value || descriptor.configurable === false) {
            return proxyFailure(context, loc);
        }
    } else {
        if (
            !validatePropertyDescriptor(target, extensible.value, descriptor).valid ||
            (descriptor.configurable === false && target.configurable)
        ) {
            return proxyFailure(context, loc);
        }
        if (
            target.kind === "data" &&
            !target.configurable &&
            target.writable &&
            descriptor.writable === false
        ) {
            return proxyFailure(context, loc);
        }
    }
    return { type: "normal", value: true };
}
function descriptorUpdateObject(
    descriptor: PropertyDescriptorUpdate,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const budget = context.tick(loc);
    if (budget.type === "throw") {
        return budget;
    }
    const object = context.realm.createObject();
    const fields: { key: string; value: Value | undefined }[] = [
        { key: "value", value: descriptor.value },
        {
            key: "writable",
            value:
                descriptor.writable === undefined
                    ? undefined
                    : { kind: "boolean", value: descriptor.writable },
        },
        { key: "get", value: descriptor.get },
        { key: "set", value: descriptor.set },
        {
            key: "enumerable",
            value:
                descriptor.enumerable === undefined
                    ? undefined
                    : { kind: "boolean", value: descriptor.enumerable },
        },
        {
            key: "configurable",
            value:
                descriptor.configurable === undefined
                    ? undefined
                    : { kind: "boolean", value: descriptor.configurable },
        },
    ];
    for (const field of fields) {
        if (field.value !== undefined) {
            object.bootstrapDefine(field.key, {
                value: field.value,
                writable: true,
                enumerable: true,
                configurable: true,
            });
        }
    }
    return normal({ kind: "object", object });
}
