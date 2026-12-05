import type { ActivationKey } from "./script-function-activation.js";
import type { ExecutableScript } from "./script-record.js";
import type { GuestObject } from "./runtime.js";
import type { Realm } from "./realm.js";
import type { ScriptEnvironment } from "./script-environment.js";
import type { PrivateName, PrivateEnvironment } from "./private-names.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { ClassInitializerRecord, PrivateMethodRecord } from "./script-internal-types.js";
// Both initializer arrays use this union: scriptc copies arrays when widening their element type.
export type CallableState = {
    async: boolean;
    generator: boolean;
    homeObject: GuestObject | null;
    classConstructor: {
        scope: number;
        bodyScope: number | null;
        derived: boolean;
        instanceFields: ClassInitializerRecord[];
        staticElements: ClassInitializerRecord[];
        instanceMethods: Map<PrivateName, PrivateMethodRecord>;
        staticMethods: Map<PrivateName, PrivateMethodRecord>;
    } | null;
    strict: boolean;
    lexicalThis: boolean;
    key: ActivationKey;
    record: ExecutableScript;
    realm: Realm;
    scopeId: number;
    environment: ScriptEnvironment;
    privateEnvironment: PrivateEnvironment | null;
    unit: ScriptSourceUnit;
    start: number;
    end: number;
    text: string;
    formals: string[];
};
export class ScriptGuestCallable {
    #state: CallableState;
    private constructor(state: CallableState) {
        this.#state = state;
    }
    static create(state: CallableState): ScriptGuestCallable {
        return new ScriptGuestCallable(state);
    }
    static check(
        callable: ScriptGuestCallable,
        key: ActivationKey,
        record: ExecutableScript,
    ): CallableState {
        if (
            !(callable instanceof ScriptGuestCallable) ||
            callable.#state.key !== key ||
            callable.#state.record !== record
        ) {
            throw new Error("invalid Script callable brand");
        }
        return callable.#state;
    }
    get homeObject(): GuestObject | null {
        return this.#state.homeObject;
    }
    get isAsync(): boolean {
        return this.#state.async;
    }
    get isGenerator(): boolean {
        return this.#state.generator;
    }
    get isClassConstructor(): boolean {
        return this.#state.classConstructor !== null;
    }
    get isDerivedClassConstructor(): boolean {
        return this.#state.classConstructor !== null && this.#state.classConstructor.derived;
    }
    get isDefaultClassConstructor(): boolean {
        return (
            this.#state.classConstructor !== null && this.#state.classConstructor.bodyScope === null
        );
    }
    get kind(): "script-guest" {
        return "script-guest";
    }
    get realm(): Realm {
        return this.#state.realm;
    }
    get record(): ExecutableScript {
        return this.#state.record;
    }
    get scopeId(): number {
        return this.#state.scopeId;
    }
    get environment(): ScriptEnvironment {
        return this.#state.environment;
    }
    get strict(): boolean {
        return this.#state.strict;
    }
    get thisMode(): "lexical" | "strict" | "global" {
        if (this.#state.lexicalThis) {
            return "lexical";
        } else if (this.#state.strict) {
            return "strict";
        } else {
            return "global";
        }
    }
    get privateEnvironment(): PrivateEnvironment | null {
        return this.#state.privateEnvironment;
    }
    sourceText(): string {
        return this.#state.text;
    }
    inspectFormals(): string[] {
        return this.#state.formals.slice();
    }
}
