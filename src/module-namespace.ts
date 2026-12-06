import type { ModuleEnvironment } from "./module-environment.js";
import { stringCompare } from "./strings.js";
import { wellKnownToStringTag } from "./symbols.js";
import {
    GuestObject,
    normal,
    sameValue,
    validatePropertyDescriptorUpdate,
    type DescriptorCompletion,
    type InternalBooleanCompletion,
    type OperationContext,
    type PropertyDescriptorUpdate,
    type PropertyKey,
    type PropertyKeysCompletion,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

export type ResolvedModuleBinding = {
    readonly environment: ModuleEnvironment;
    readonly name: string;
};

// Export resolution precedes namespace creation. Retain binding identities, not
// their current values: both Get and GetOwnProperty must observe TDZ and writes.
export class ModuleNamespace extends GuestObject {
    private readonly exports: Map<string, ResolvedModuleBinding> = new Map();
    private readonly names: string[] = [];

    constructor(exports: Map<string, ResolvedModuleBinding>) {
        super(null, true);
        for (const [name, binding] of exports) {
            this.exports.set(name, { environment: binding.environment, name: binding.name });
            this.names.push(name);
        }
        this.names.sort((left: string, right: string): number => stringCompare(left, right));
        this.bootstrapDefine(wellKnownToStringTag, {
            value: { kind: "string", value: "Module" },
            writable: false,
            enumerable: false,
            configurable: false,
        });
        this.preventExtensions();
    }

    protected override ordinaryPrototypeLookup(): boolean {
        return false;
    }

    override internalGetOwnProperty(
        key: PropertyKey,
        context: OperationContext,
        loc: Location,
    ): DescriptorCompletion {
        if (typeof key !== "string") {
            return super.internalGetOwnProperty(key, context, loc);
        }
        if (!this.exports.has(key)) {
            return { type: "normal", value: undefined };
        }
        const result = this.internalGet(key, { kind: "object", object: this }, context, loc);
        if (result.type === "throw") {
            return result;
        }
        return {
            type: "normal",
            value: {
                kind: "data",
                value: result.value,
                writable: true,
                enumerable: true,
                configurable: false,
            },
        };
    }

    override defineOwnProperty(
        key: PropertyKey,
        desc: PropertyDescriptorUpdate,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        validatePropertyDescriptorUpdate(desc);
        if (typeof key !== "string") {
            return super.defineOwnProperty(key, desc, context, loc);
        }
        const current = this.internalGetOwnProperty(key, context, loc);
        if (current.type === "throw") {
            return current;
        }
        if (
            current.value === undefined ||
            current.value.kind !== "data" ||
            desc.configurable === true ||
            desc.enumerable === false ||
            desc.get !== undefined ||
            desc.set !== undefined ||
            desc.writable === false
        ) {
            return { type: "normal", value: false };
        }
        return {
            type: "normal",
            value: desc.value === undefined || sameValue(desc.value, current.value.value),
        };
    }

    override internalHasProperty(
        key: PropertyKey,
        loc: Location,
        context?: OperationContext,
    ): InternalBooleanCompletion {
        return typeof key === "string"
            ? { type: "normal", value: this.exports.has(key) }
            : super.internalHasProperty(key, loc, context);
    }

    override internalGet(
        key: PropertyKey,
        receiver: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        if (typeof key !== "string") {
            return super.internalGet(key, receiver, context, loc);
        }
        const binding = this.exports.get(key);
        return binding === undefined
            ? normal()
            : binding.environment.getBindingValue(binding.name, context, loc);
    }

    override internalSet(
        _key: PropertyKey,
        _value: Value,
        _receiver: Value,
        _context: OperationContext,
        _loc: Location,
    ): InternalBooleanCompletion {
        return { type: "normal", value: false };
    }

    override internalDelete(
        key: PropertyKey,
        context?: OperationContext,
        loc?: Location,
    ): InternalBooleanCompletion {
        return typeof key === "string"
            ? { type: "normal", value: !this.exports.has(key) }
            : super.internalDelete(key, context, loc);
    }

    override ownPropertyKeys(): PropertyKey[] {
        const keys: PropertyKey[] = [];
        for (const name of this.names) {
            keys.push(name);
        }
        keys.push(...super.ownPropertyKeys());
        return keys;
    }

    override internalOwnPropertyKeys(
        context: OperationContext,
        loc: Location,
    ): PropertyKeysCompletion {
        const keys: PropertyKey[] = [];
        for (const name of this.names) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            keys.push(name);
        }
        keys.push(...super.ownPropertyKeys());
        return { type: "normal", value: keys };
    }
}
