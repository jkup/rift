import type { ModuleEnvironment } from "./module-environment.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import { evaluateModuleSync } from "./module-evaluation.js";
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

export type ResolvedModuleBinding =
    | { readonly source: Value }
    | {
          readonly environment: ModuleEnvironment;
          readonly name: string;
      };

// Export resolution precedes namespace creation. Retain binding identities, not
// their current values: both Get and GetOwnProperty must observe TDZ and writes.
export class ModuleNamespace extends GuestObject {
    private readonly exports: Map<string, ResolvedModuleBinding> = new Map();
    private readonly names: string[] = [];

    constructor(
        exports: Map<string, ResolvedModuleBinding>,
        private readonly deferred: ModuleLinkRecord | null = null,
    ) {
        super(null, true);
        for (const [name, binding] of exports) {
            // A deferred namespace omits the then export even from OwnPropertyKeys.
            if (deferred !== null && name === "then") {
                continue;
            }
            if ("source" in binding) {
                this.exports.set(name, { source: binding.source });
            } else {
                this.exports.set(name, { environment: binding.environment, name: binding.name });
            }
            this.names.push(name);
        }
        this.names.sort((left: string, right: string): number => stringCompare(left, right));
        this.bootstrapDefine(wellKnownToStringTag, {
            value: { kind: "string", value: deferred === null ? "Module" : "Deferred Module" },
            writable: false,
            enumerable: false,
            configurable: false,
        });
        this.preventExtensions();
    }

    protected override ordinaryPrototypeLookup(): boolean {
        return false;
    }

    // Symbol keys and the promise assimilation lookup of "then" are ordinary
    // properties of a deferred namespace. Neither can trigger evaluation.
    private ensureEvaluated(context?: OperationContext, loc?: Location): ValueCompletion {
        if (this.deferred === null) {
            return normal();
        }
        if (context === undefined || loc === undefined) {
            throw new Error("deferred module access requires an operation context");
        }
        return evaluateModuleSync(this.deferred, context, loc);
    }

    override internalGetOwnProperty(
        key: PropertyKey,
        context: OperationContext,
        loc: Location,
    ): DescriptorCompletion {
        if (typeof key !== "string" || (this.deferred !== null && key === "then")) {
            return super.internalGetOwnProperty(key, context, loc);
        }
        const ready = this.ensureEvaluated(context, loc);
        if (ready.type === "throw") {
            return ready;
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
        if (typeof key !== "string" || (this.deferred !== null && key === "then")) {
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
        if (typeof key !== "string" || (this.deferred !== null && key === "then")) {
            return super.internalHasProperty(key, loc, context);
        }
        const ready = this.ensureEvaluated(context, loc);
        return ready.type === "throw" ? ready : { type: "normal", value: this.exports.has(key) };
    }

    override internalGet(
        key: PropertyKey,
        receiver: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        if (typeof key !== "string" || (this.deferred !== null && key === "then")) {
            return super.internalGet(key, receiver, context, loc);
        }
        const ready = this.ensureEvaluated(context, loc);
        if (ready.type === "throw") {
            return ready;
        }
        const binding = this.exports.get(key);
        if (binding === undefined) {
            return normal();
        }
        return "source" in binding
            ? normal(binding.source)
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
        if (typeof key !== "string" || (this.deferred !== null && key === "then")) {
            return super.internalDelete(key, context, loc);
        }
        const ready = this.ensureEvaluated(context, loc);
        return ready.type === "throw" ? ready : { type: "normal", value: !this.exports.has(key) };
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
        const ready = this.ensureEvaluated(context, loc);
        if (ready.type === "throw") {
            return ready;
        }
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
