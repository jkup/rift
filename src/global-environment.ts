import type { Realm } from "./realm.js";
import {
    GuestObject,
    UNDEFINED,
    languageFailure,
    normal,
    type Value,
    type ValueCompletion,
    type InternalBooleanCompletion,
    type OperationContext,
    type ThrowCompletion,
    type DataDescriptorUpdate,
} from "./runtime.js";
import type { Location } from "./syntax.js";

// Ordinary-object global environment with let/const declarative bindings.
// Declaration conflict checks and ordering belong to the instantiation caller.
export class GlobalEnvironment {
    private readonly lexicals: Map<
        string,
        { initialized: boolean; mutable: boolean; value: Value }
    > = new Map();
    constructor(
        readonly globalObject: GuestObject,
        private readonly globalThisObject: GuestObject,
    ) {}

    hasLexicalDeclaration(name: string): boolean {
        return this.lexicals.has(name);
    }
    hasBinding(name: string, loc: Location, context?: OperationContext): InternalBooleanCompletion {
        if (this.lexicals.has(name)) {
            return { type: "normal", value: true };
        }
        return this.globalObject.internalHasProperty(name, loc, context);
    }
    createMutableBinding(name: string, loc: Location, realm: Realm | null): ValueCompletion {
        if (this.lexicals.has(name)) {
            return languageFailure(realm, "TypeError", "binding already exists: " + name, loc);
        }
        this.lexicals.set(name, { initialized: false, mutable: true, value: UNDEFINED });
        return normal();
    }
    createImmutableBinding(name: string, loc: Location, realm: Realm | null): ValueCompletion {
        if (this.lexicals.has(name)) {
            return languageFailure(realm, "TypeError", "binding already exists: " + name, loc);
        }
        this.lexicals.set(name, { initialized: false, mutable: false, value: UNDEFINED });
        return normal();
    }
    initializeBinding(
        name: string,
        value: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        const binding = this.lexicals.get(name);
        if (binding !== undefined) {
            if (binding.initialized) {
                throw new Error("binding already initialized: " + name);
            }
            binding.value = value;
            binding.initialized = true;
            return normal();
        }
        return this.setObjectBinding(name, value, false, context, loc);
    }
    getBindingValue(
        name: string,
        context: OperationContext,
        loc: Location,
        strict = true,
    ): ValueCompletion {
        const binding = this.lexicals.get(name);
        if (binding !== undefined) {
            if (!binding.initialized) {
                return languageFailure(
                    context.realm,
                    "ReferenceError",
                    name + " is not initialized",
                    loc,
                );
            }
            return normal(binding.value);
        }
        const present = this.globalObject.internalHasProperty(name, loc, context);
        if (present.type === "throw") {
            return present;
        }
        if (!present.value) {
            return strict
                ? languageFailure(context.realm, "ReferenceError", name + " is not defined", loc)
                : normal();
        }
        return this.globalObject.internalGet(
            name,
            { kind: "object", object: this.globalObject },
            context,
            loc,
        );
    }
    setMutableBinding(
        name: string,
        value: Value,
        context: OperationContext,
        loc: Location,
        strict = true,
    ): ValueCompletion {
        const binding = this.lexicals.get(name);
        if (binding !== undefined) {
            if (!binding.initialized) {
                return languageFailure(
                    context.realm,
                    "ReferenceError",
                    name + " is not initialized",
                    loc,
                );
            }
            if (!binding.mutable) {
                return languageFailure(context.realm, "TypeError", name + " is immutable", loc);
            }
            binding.value = value;
            return normal();
        }
        return this.setObjectBinding(name, value, strict, context, loc);
    }
    private setObjectBinding(
        name: string,
        value: Value,
        strict: boolean,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        const present = this.globalObject.internalHasProperty(name, loc, context);
        if (present.type === "throw") {
            return present;
        }
        if (!present.value && strict) {
            return languageFailure(context.realm, "ReferenceError", name + " is not defined", loc);
        }
        return this.setObjectProperty(name, value, strict, context, loc);
    }
    private setObjectProperty(
        name: string,
        value: Value,
        strict: boolean,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        const result = this.globalObject.internalSet(
            name,
            value,
            { kind: "object", object: this.globalObject },
            context,
            loc,
        );
        if (result.type === "throw") {
            return result;
        }
        if (!result.value && strict) {
            return languageFailure(
                context.realm,
                "TypeError",
                "property is not writable: " + name,
                loc,
            );
        }
        return normal();
    }
    deleteBinding(
        name: string,
        _context: OperationContext,
        _loc: Location,
    ): InternalBooleanCompletion {
        if (this.lexicals.has(name)) {
            return { type: "normal", value: false };
        }
        return this.globalObject.internalDelete(name);
    }
    setUnresolvableBinding(
        name: string,
        value: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        return this.setObjectProperty(name, value, false, context, loc);
    }
    getThisBinding(): Value {
        return { kind: "object", object: this.globalThisObject };
    }
    withBaseObject(): Value {
        return UNDEFINED;
    }
    hasRestrictedGlobalProperty(name: string): InternalBooleanCompletion {
        const own = this.globalObject.getOwnProperty(name);
        return { type: "normal", value: own !== undefined && !own.configurable };
    }
    canDeclareGlobalVar(name: string): InternalBooleanCompletion {
        return {
            type: "normal",
            value:
                this.globalObject.getOwnProperty(name) !== undefined ||
                this.globalObject.isExtensible(),
        };
    }
    canDeclareGlobalFunction(name: string): InternalBooleanCompletion {
        const own = this.globalObject.getOwnProperty(name);
        return {
            type: "normal",
            value:
                own === undefined
                    ? this.globalObject.isExtensible()
                    : own.configurable || (own.kind === "data" && own.writable && own.enumerable),
        };
    }
    createGlobalVarBinding(
        name: string,
        context: OperationContext,
        loc: Location,
        deletable = false,
    ): ValueCompletion {
        const own = this.globalObject.getOwnProperty(name);
        const extensible = this.globalObject.isExtensible();
        if (own === undefined && extensible) {
            const result = this.defineObjectProperty(
                name,
                { value: UNDEFINED, writable: true, enumerable: true, configurable: deletable },
                context,
                loc,
            );
            if (result.type === "throw") {
                return result;
            }
            // ObjectEnvironment initialization, not composite lexical dispatch.
            return this.setObjectBinding(name, UNDEFINED, false, context, loc);
        }
        return normal();
    }
    createGlobalFunctionBinding(
        name: string,
        value: Value,
        context: OperationContext,
        loc: Location,
        deletable = false,
    ): ValueCompletion {
        const own = this.globalObject.getOwnProperty(name);
        const desc: DataDescriptorUpdate =
            own === undefined || own.configurable
                ? { value, writable: true, enumerable: true, configurable: deletable }
                : { value };
        const defined = this.defineObjectProperty(name, desc, context, loc);
        if (defined.type === "throw") {
            return defined;
        }
        // The spec requires Set(false), even following a successful definition.
        return this.setObjectProperty(name, value, false, context, loc);
    }
    private defineObjectProperty(
        name: string,
        desc: DataDescriptorUpdate,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        const result = this.globalObject.defineOwnProperty(name, desc, context, loc);
        if (result.type === "throw") {
            return result;
        }
        if (!result.value) {
            return languageFailure(
                context.realm,
                "TypeError",
                "cannot define global property: " + name,
                loc,
            );
        }
        return normal();
    }
}

// Host-only strict environment references. Capture the base, not a property or
// lexical cell. In particular, an unresolved base stays unresolved after effects.
export type StrictGlobalReference = {
    readonly environment: GlobalEnvironment | null;
    readonly name: string;
    readonly loc: Location;
};
export type GlobalReferenceCompletion =
    | { type: "normal"; reference: StrictGlobalReference }
    | ThrowCompletion;
export function resolveStrictGlobalBinding(
    environment: GlobalEnvironment,
    name: string,
    loc: Location,
    context?: OperationContext,
): GlobalReferenceCompletion {
    const present = environment.hasBinding(name, loc, context);
    if (present.type === "throw") {
        return present;
    }
    return {
        type: "normal",
        reference: {
            environment: present.value ? environment : null,
            name,
            loc: { line: loc.line, column: loc.column },
        },
    };
}
export function getStrictGlobalBinding(
    reference: StrictGlobalReference,
    context: OperationContext,
): ValueCompletion {
    if (reference.environment === null) {
        return languageFailure(
            context.realm,
            "ReferenceError",
            reference.name + " is not defined",
            reference.loc,
        );
    }
    return reference.environment.getBindingValue(reference.name, context, reference.loc);
}
export function putStrictGlobalBinding(
    reference: StrictGlobalReference,
    value: Value,
    context: OperationContext,
): ValueCompletion {
    if (reference.environment === null) {
        return languageFailure(
            context.realm,
            "ReferenceError",
            reference.name + " is not defined",
            reference.loc,
        );
    }
    return reference.environment.setMutableBinding(reference.name, value, context, reference.loc);
}
