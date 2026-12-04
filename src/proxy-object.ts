import type { Location } from "./syntax.js";
import {
    GuestObject,
    type OperationContext,
    type Value,
    type PropertyKey,
    type PropertyDescriptorUpdate,
    type ValueCompletion,
    type InternalBooleanCompletion,
    type DescriptorCompletion,
    type PrototypeCompletion,
    type PropertyKeysCompletion,
} from "./runtime.js";
import type { Realm } from "./realm.js";
import {
    ProxyState,
    type ProxyCallable,
    enterProxyOperation,
    leaveProxyOperation,
} from "./proxy-state.js";
import { proxyGet, proxySet, proxyHas, proxyDelete } from "./proxy-properties.js";
import { proxyGetOwnProperty, proxyDefineProperty } from "./proxy-descriptors.js";
import {
    proxyGetPrototype,
    proxySetPrototype,
    proxyIsExtensible,
    proxyPreventExtensions,
} from "./proxy-prototypes.js";
import { proxyOwnKeys } from "./proxy-keys.js";

export class GuestProxy extends GuestObject {
    readonly proxyState: ProxyState;
    constructor(target: GuestObject, handler: GuestObject, realm: Realm) {
        const state = new ProxyState(target, handler);
        const callable: ProxyCallable | null =
            target.callable === null
                ? null
                : { kind: "proxy", realm: target.callable.realm, state };
        super(null, false, callable, target.constructorSlot === null ? null : callable);
        if (realm.profile !== "script") {
            throw new Error("Proxy requires Script Realm");
        }
        this.proxyState = state;
    }
    protected override ordinaryPrototypeLookup(): boolean {
        return false;
    }
    override internalGet(
        key: PropertyKey,
        receiver: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("get", context, loc);
            return found.type === "throw"
                ? found
                : proxyGet(found.value, key, receiver, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalSet(
        key: PropertyKey,
        value: Value,
        receiver: Value,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("set", context, loc);
            return found.type === "throw"
                ? found
                : proxySet(found.value, key, value, receiver, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalHasProperty(
        key: PropertyKey,
        loc: Location,
        context?: OperationContext,
    ): InternalBooleanCompletion {
        if (context === undefined || loc === undefined) {
            throw new Error("Proxy operation requires a context");
        }
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("has", context, loc);
            return found.type === "throw" ? found : proxyHas(found.value, key, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalDelete(
        key: PropertyKey,
        context?: OperationContext,
        loc?: Location,
    ): InternalBooleanCompletion {
        if (context === undefined || loc === undefined) {
            throw new Error("Proxy operation requires a context");
        }
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("deleteProperty", context, loc);
            return found.type === "throw" ? found : proxyDelete(found.value, key, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalGetOwnProperty(
        key: PropertyKey,
        context: OperationContext,
        loc: Location,
    ): DescriptorCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("getOwnPropertyDescriptor", context, loc);
            return found.type === "throw"
                ? found
                : proxyGetOwnProperty(found.value, key, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override defineOwnProperty(
        key: PropertyKey,
        descriptor: PropertyDescriptorUpdate,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("defineProperty", context, loc);
            return found.type === "throw"
                ? found
                : proxyDefineProperty(found.value, key, descriptor, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalGetPrototypeOf(context: OperationContext, loc: Location): PrototypeCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("getPrototypeOf", context, loc);
            return found.type === "throw" ? found : proxyGetPrototype(found.value, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalSetPrototypeOf(
        prototype: GuestObject | null,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("setPrototypeOf", context, loc);
            return found.type === "throw"
                ? found
                : proxySetPrototype(found.value, prototype, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalIsExtensible(
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("isExtensible", context, loc);
            return found.type === "throw" ? found : proxyIsExtensible(found.value, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalPreventExtensions(
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("preventExtensions", context, loc);
            return found.type === "throw"
                ? found
                : proxyPreventExtensions(found.value, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
    override internalOwnPropertyKeys(
        context: OperationContext,
        loc: Location,
    ): PropertyKeysCompletion {
        const budget = enterProxyOperation(context, loc);
        if (budget.type === "throw") {
            return budget;
        }
        try {
            const found = this.proxyState.trap("ownKeys", context, loc);
            return found.type === "throw" ? found : proxyOwnKeys(found.value, context, loc);
        } finally {
            leaveProxyOperation(context);
        }
    }
}
