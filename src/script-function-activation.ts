import { ScriptFunctionEnvironment, type ScriptEnvironment } from "./script-environment.js";
import type { ScriptGuestCallable } from "./script-record.js";
import type { Realm } from "./realm.js";
import type { Location } from "./syntax.js";
import {
    normal,
    languageFailure,
    type Value,
    type ValueCompletion,
    type GuestObject,
} from "./runtime.js";

export class ActivationKey {}

// The record owns only a key. Each transient activation owns its phase and key;
// no registry on the record keeps completed or abandoned activations alive.
export class FunctionActivation extends ScriptFunctionEnvironment {
    #ownerKey: ActivationKey;
    #scopeId: number;
    #thisInitialized: boolean;
    #boundThis: Value;
    #bodyEnvironment: ScriptEnvironment | null = null;
    #variableEnvironment: ScriptEnvironment | null = null;
    #phase: "fresh" | "started" | "complete" = "fresh";
    constructor(
        key: ActivationKey,
        scopeId: number,
        outer: ScriptEnvironment,
        callable: ScriptGuestCallable,
        receiver: Value,
        newTarget: Value,
        readonly callee: GuestObject | null,
    ) {
        super(outer, receiver, callable, newTarget);
        this.#thisInitialized = !callable.isDerivedClassConstructor;
        this.#boundThis = receiver;
        this.#ownerKey = key;
        this.#scopeId = scopeId;
    }
    inspectThis(): Value {
        return this.#boundThis;
    }
    getThisBinding(realm: Realm, loc: Location): ValueCompletion {
        return this.#thisInitialized
            ? normal(this.#boundThis)
            : languageFailure(realm, "ReferenceError", "this has not been initialized", loc);
    }
    bindThis(value: Value, realm: Realm, loc: Location): ValueCompletion {
        if (!this.callable.isDerivedClassConstructor || value.kind !== "object") {
            throw new Error("invalid derived this binding");
        }
        if (this.#thisInitialized) {
            return languageFailure(
                realm,
                "ReferenceError",
                "this has already been initialized",
                loc,
            );
        }
        this.#boundThis = value;
        this.#thisInitialized = true;
        return normal(value);
    }
    checkFresh(key: ActivationKey, scopeId: number): void {
        if (key !== this.#ownerKey || scopeId !== this.#scopeId || this.#phase !== "fresh") {
            throw new Error("invalid fresh Script activation");
        }
    }
    begin(key: ActivationKey, scopeId: number): void {
        this.checkFresh(key, scopeId);
        this.#phase = "started";
    }
    complete(
        key: ActivationKey,
        scopeId: number,
        bodyEnvironment: ScriptEnvironment,
        variableEnvironment: ScriptEnvironment,
    ): void {
        if (key !== this.#ownerKey || scopeId !== this.#scopeId || this.#phase !== "started") {
            throw new Error("invalid started Script activation");
        }
        this.#bodyEnvironment = bodyEnvironment;
        this.#variableEnvironment = variableEnvironment;
        this.#phase = "complete";
    }
    bodyEnvironment(key: ActivationKey): ScriptEnvironment {
        if (
            key !== this.#ownerKey ||
            this.#phase !== "complete" ||
            this.#bodyEnvironment === null
        ) {
            throw new Error("incomplete Script function activation");
        }
        return this.#bodyEnvironment;
    }
    variableEnvironment(key: ActivationKey): ScriptEnvironment {
        if (
            key !== this.#ownerKey ||
            this.#phase !== "complete" ||
            this.#variableEnvironment === null
        ) {
            throw new Error("incomplete Script function activation");
        }
        return this.#variableEnvironment;
    }
}
