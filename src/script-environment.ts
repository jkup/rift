import type { ModuleEnvironment } from "./module-environment.js";
import type { DisposableResource } from "./disposable-resource.js";
import { GlobalEnvironment } from "./global-environment.js";
import { WithEnvironmentRecord } from "./with-environment.js";
import {
    UNDEFINED,
    languageFailure,
    normal,
    type Value,
    type ValueCompletion,
    type InternalBooleanCompletion,
    type OperationContext,
    type ThrowCompletion,
    type GuestObject,
} from "./runtime.js";
import type { Location } from "./syntax.js";
import type { ScriptGuestCallable } from "./script-record.js";

export type ScriptEnvironment =
    | ModuleEnvironment
    | ScriptDeclarativeEnvironment
    | ScriptFunctionEnvironment
    | ScriptClassInitializationEnvironment
    | ScriptObjectEnvironment
    | { readonly kind: "global"; readonly record: GlobalEnvironment };

export class ScriptObjectEnvironment {
    readonly kind = "object";
    readonly record: WithEnvironmentRecord;
    constructor(
        readonly outer: ScriptEnvironment,
        object: GuestObject,
    ) {
        this.record = new WithEnvironmentRecord(object);
    }
}

export type ScriptDeclarationEnvironment = Exclude<ScriptEnvironment, ScriptObjectEnvironment>;

export function declarationEnvironment(
    environment: ScriptEnvironment,
): ScriptDeclarationEnvironment {
    if (environment.kind === "object") {
        throw new Error("declarations cannot belong to a with environment");
    }
    return environment;
}

export function initializeScriptBinding(
    environment: ScriptEnvironment,
    name: string,
    value: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const target = declarationEnvironment(environment);
    return target.kind === "global"
        ? target.record.initializeBinding(name, value, context, loc)
        : target.initializeBinding(name, value, context, loc);
}

// Strict immutable bindings throw on all writes; named-function bindings only
// throw for strict references.
// Mapped arguments retain these cells even if a binding is later deleted.
export type ScriptBindingCell = {
    initialized: boolean;
    mutable: boolean;
    strict: boolean;
    value: Value;
};
export class ScriptLocalBindings {
    readonly resources: DisposableResource[] = [];
    private readonly bindings: Map<string, ScriptBindingCell> = new Map();
    private readonly deletableNames: Set<string> = new Set();
    constructor(readonly outer: ScriptEnvironment) {}
    parameterCell(name: string): ScriptBindingCell {
        const binding = this.bindings.get(name);
        if (binding === undefined || !binding.mutable) {
            throw new Error("missing mutable parameter: " + name);
        }
        return binding;
    }
    hasBinding(name: string, _loc: Location): InternalBooleanCompletion {
        return { type: "normal", value: this.bindings.has(name) };
    }
    createMutableBinding(name: string, _loc: Location, deletable = false): ValueCompletion {
        if (this.bindings.has(name)) {
            throw new Error("binding already exists: " + name);
        }
        this.bindings.set(name, {
            initialized: false,
            mutable: true,
            strict: false,
            value: UNDEFINED,
        });
        if (deletable) {
            this.deletableNames.add(name);
        }
        return normal();
    }
    createImmutableBinding(name: string, _loc: Location, strict = true): ValueCompletion {
        if (this.bindings.has(name)) {
            throw new Error("binding already exists: " + name);
        }
        this.bindings.set(name, { initialized: false, mutable: false, strict, value: UNDEFINED });
        return normal();
    }
    initializeBinding(
        name: string,
        value: Value,
        _context: OperationContext,
        _loc: Location,
    ): ValueCompletion {
        const binding = this.bindings.get(name);
        if (binding === undefined) {
            throw new Error("missing binding: " + name);
        }
        if (binding.initialized) {
            throw new Error("binding already initialized: " + name);
        }
        binding.value = value;
        binding.initialized = true;
        return normal();
    }
    getBindingValue(
        name: string,
        context: OperationContext,
        loc: Location,
        _strict = true,
    ): ValueCompletion {
        const binding = this.bindings.get(name);
        if (binding === undefined) {
            throw new Error("missing binding: " + name);
        }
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
    setMutableBinding(
        name: string,
        value: Value,
        context: OperationContext,
        loc: Location,
        strict = true,
    ): ValueCompletion {
        const binding = this.bindings.get(name);
        if (binding === undefined) {
            if (strict) {
                return languageFailure(
                    context.realm,
                    "ReferenceError",
                    name + " is not defined",
                    loc,
                );
            }
            this.createMutableBinding(name, loc, true);
            return this.initializeBinding(name, value, context, loc);
        }
        if (!binding.initialized) {
            return languageFailure(
                context.realm,
                "ReferenceError",
                name + " is not initialized",
                loc,
            );
        }
        if (!binding.mutable) {
            return strict || binding.strict
                ? languageFailure(context.realm, "TypeError", name + " is immutable", loc)
                : normal();
        }
        binding.value = value;
        return normal();
    }
    deleteBinding(name: string): InternalBooleanCompletion {
        if (!this.bindings.has(name)) {
            return { type: "normal", value: true };
        }
        if (!this.deletableNames.has(name)) {
            return { type: "normal", value: false };
        }
        this.bindings.delete(name);
        this.deletableNames.delete(name);
        return { type: "normal", value: true };
    }
}
export class ScriptDeclarativeEnvironment extends ScriptLocalBindings {
    readonly kind = "declarative";
}
export class ScriptFunctionEnvironment extends ScriptLocalBindings {
    readonly kind = "function";
    // Host metadata only. This record neither creates nor invokes a callable.
    constructor(
        outer: ScriptEnvironment,
        readonly thisValue: Value,
        readonly callable: ScriptGuestCallable,
        readonly newTarget: Value = UNDEFINED,
    ) {
        super(outer);
    }
}
export class ScriptClassInitializationEnvironment extends ScriptLocalBindings {
    readonly kind = "class-initializer";
    readonly newTarget: Value = UNDEFINED;
    constructor(
        outer: ScriptEnvironment,
        readonly thisValue: Value,
        readonly homeObject: GuestObject,
    ) {
        super(outer);
    }
}
export type ScriptBindingReference = {
    readonly base: ScriptEnvironment | null;
    readonly name: string;
    readonly strict: boolean;
    readonly loc: Location;
};
export type ScriptReferenceCompletion =
    | { type: "normal"; reference: ScriptBindingReference }
    | ThrowCompletion;
export function resolveScriptBinding(
    environment: ScriptEnvironment,
    name: string,
    loc: Location,
    strict = true,
    context?: OperationContext,
): ScriptReferenceCompletion {
    let current: ScriptEnvironment | null = environment;
    while (current !== null) {
        let present: InternalBooleanCompletion;
        if (current.kind === "global") {
            present = current.record.hasBinding(name, loc, context);
        } else if (current.kind === "object") {
            if (context === undefined) {
                throw new Error("object environment requires an operation context");
            }
            present = current.record.hasBinding(name, loc, context);
        } else {
            present = current.hasBinding(name, loc);
        }
        if (present.type === "throw") {
            return present;
        }
        if (present.value) {
            break;
        }
        current = current.kind === "global" ? null : current.outer;
    }
    return {
        type: "normal",
        reference: { base: current, name, strict, loc: { line: loc.line, column: loc.column } },
    };
}
export function getScriptBinding(
    reference: ScriptBindingReference,
    context: OperationContext,
): ValueCompletion {
    const base = reference.base;
    if (base === null) {
        return languageFailure(
            context.realm,
            "ReferenceError",
            reference.name + " is not defined",
            reference.loc,
        );
    }
    // ScriptC needs each differently typed record narrowed separately.
    if (base.kind === "object") {
        return base.record.getBindingValue(
            reference.name,
            context,
            reference.loc,
            reference.strict,
        );
    }
    return base.kind === "global"
        ? base.record.getBindingValue(reference.name, context, reference.loc, reference.strict)
        : base.getBindingValue(reference.name, context, reference.loc);
}
export function putScriptBinding(
    reference: ScriptBindingReference,
    value: Value,
    context: OperationContext,
): ValueCompletion {
    const base = reference.base;
    if (base === null) {
        return reference.strict
            ? languageFailure(
                  context.realm,
                  "ReferenceError",
                  reference.name + " is not defined",
                  reference.loc,
              )
            : context.realm.globalEnvironment.setUnresolvableBinding(
                  reference.name,
                  value,
                  context,
                  reference.loc,
              );
    }
    if (base.kind === "object") {
        return base.record.setMutableBinding(
            reference.name,
            value,
            context,
            reference.loc,
            reference.strict,
        );
    }
    return base.kind === "global"
        ? base.record.setMutableBinding(
              reference.name,
              value,
              context,
              reference.loc,
              reference.strict,
          )
        : base.setMutableBinding(reference.name, value, context, reference.loc, reference.strict);
}
export function scriptIdentifierReceiver(reference: ScriptBindingReference): Value {
    return reference.base?.kind === "object"
        ? { kind: "object", object: reference.base.record.bindingObject }
        : UNDEFINED;
}

export function deleteScriptBinding(
    reference: ScriptBindingReference,
    context: OperationContext,
): ValueCompletion {
    if (reference.strict) {
        throw new Error("strict identifier deletion");
    }
    const base = reference.base;
    if (base === null) {
        return normal({ kind: "boolean", value: true });
    }
    let result: InternalBooleanCompletion;
    if (base.kind === "object") {
        result = base.record.deleteBinding(reference.name, context, reference.loc);
    } else if (base.kind === "global") {
        result = base.record.deleteBinding(reference.name, context, reference.loc);
    } else {
        result = base.deleteBinding(reference.name);
    }
    if (result.type === "throw") {
        return result;
    }
    return normal({ kind: "boolean", value: result.value });
}

export function scriptThisEnvironment(
    environment: ScriptEnvironment,
): ScriptFunctionEnvironment | ScriptClassInitializationEnvironment | ModuleEnvironment | null {
    let current = environment;
    while (current.kind !== "global") {
        if (
            current.kind === "class-initializer" ||
            current.kind === "module" ||
            (current.kind === "function" && current.callable.thisMode !== "lexical")
        ) {
            return current;
        }
        current = current.outer;
    }
    return null;
}
