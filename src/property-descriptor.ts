import { UNDEFINED, sameValue } from "./runtime.js";
import type {
    Value,
    PropertyDescriptor,
    PropertyDescriptorUpdate,
    DescriptorValidation,
} from "./runtime.js";

export function definitionDescriptor(
    kind: string,
    value: Value,
    enumerable: boolean,
): PropertyDescriptorUpdate {
    if (kind === "get") {
        return { get: value, enumerable, configurable: true };
    }
    if (kind === "set") {
        return { set: value, enumerable, configurable: true };
    }
    return { value, writable: true, enumerable, configurable: true };
}

// Trusted internal records are checked before any exotic coercion or storage.
export function validatePropertyDescriptorUpdate(desc: PropertyDescriptorUpdate): void {
    const data = desc.value !== undefined || desc.writable !== undefined;
    const accessor = desc.get !== undefined || desc.set !== undefined;
    if (data && accessor) {
        throw new Error("mixed property descriptor");
    }
    if (!accessor) {
        return;
    }
    validateAccessorEndpoint(desc.get);
    validateAccessorEndpoint(desc.set);
}
function validateAccessorEndpoint(endpoint: Value | undefined): void {
    if (
        endpoint !== undefined &&
        endpoint.kind !== "undefined" &&
        (endpoint.kind !== "object" || endpoint.object.callable === null)
    ) {
        throw new Error("invalid accessor endpoint");
    }
}
export function copyDescriptor(desc: PropertyDescriptor): PropertyDescriptor {
    if (desc.kind === "data") {
        return {
            kind: "data",
            value: desc.value,
            writable: desc.writable,
            enumerable: desc.enumerable,
            configurable: desc.configurable,
        };
    }
    return {
        kind: "accessor",
        get: desc.get,
        set: desc.set,
        enumerable: desc.enumerable,
        configurable: desc.configurable,
    };
}
// Pure ValidateAndApplyPropertyDescriptor construction. The caller commits once.
export function validatePropertyDescriptor(
    current: PropertyDescriptor | undefined,
    extensible: boolean,
    desc: PropertyDescriptorUpdate,
): DescriptorValidation {
    const data = desc.value !== undefined || desc.writable !== undefined;
    const accessor = desc.get !== undefined || desc.set !== undefined;
    if (current === undefined && !extensible) {
        return { valid: false };
    }
    if (current !== undefined && !current.configurable) {
        if (
            desc.configurable === true ||
            (desc.enumerable !== undefined && desc.enumerable !== current.enumerable)
        ) {
            return { valid: false };
        }
        if ((current.kind === "data" && accessor) || (current.kind === "accessor" && data)) {
            return { valid: false };
        }
        if (current.kind === "accessor") {
            if (desc.get !== undefined && !sameValue(desc.get, current.get)) {
                return { valid: false };
            }
            if (desc.set !== undefined && !sameValue(desc.set, current.set)) {
                return { valid: false };
            }
        } else if (!current.writable) {
            if (
                desc.writable === true ||
                (desc.value !== undefined && !sameValue(desc.value, current.value))
            ) {
                return { valid: false };
            }
            // A SameValue request on frozen data is a successful no-op, including
            // the stored Value wrapper identity (2025 10.1.6.3 step 5.e.iii).
            if (desc.value !== undefined) {
                return { valid: true, descriptor: copyDescriptor(current) };
            }
        }
    }
    const enumerable = desc.enumerable ?? current?.enumerable ?? false;
    const configurable = desc.configurable ?? current?.configurable ?? false;
    if (accessor || (!data && current !== undefined && current.kind === "accessor")) {
        const previous = current !== undefined && current.kind === "accessor" ? current : undefined;
        let get: Value;
        if (desc.get !== undefined) {
            get = desc.get;
        } else {
            get = previous === undefined ? UNDEFINED : previous.get;
        }
        let set: Value;
        if (desc.set !== undefined) {
            set = desc.set;
        } else {
            set = previous === undefined ? UNDEFINED : previous.set;
        }
        return {
            valid: true,
            descriptor: {
                kind: "accessor",
                get,
                set,
                enumerable,
                configurable,
            },
        };
    }
    const previous = current !== undefined && current.kind === "data" ? current : undefined;
    let value: Value;
    if (desc.value !== undefined) {
        value = desc.value;
    } else {
        value = previous === undefined ? UNDEFINED : previous.value;
    }
    let writable: boolean;
    if (desc.writable !== undefined) {
        writable = desc.writable;
    } else {
        writable = previous === undefined ? false : previous.writable;
    }
    return {
        valid: true,
        descriptor: {
            kind: "data",
            value,
            writable,
            enumerable,
            configurable,
        },
    };
}
