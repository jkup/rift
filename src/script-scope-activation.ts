import { ActivationKey } from "./script-function-activation.js";
import { ScriptDeclarativeEnvironment, type ScriptEnvironment } from "./script-environment.js";

export class BlockActivation extends ScriptDeclarativeEnvironment {
    #ownerKey: ActivationKey;
    #scopeId: number;
    #originalOuter: ScriptEnvironment;
    #phase: "fresh" | "started" | "complete" = "fresh";
    constructor(key: ActivationKey, scopeId: number, outer: ScriptEnvironment) {
        super(outer);
        this.#ownerKey = key;
        this.#scopeId = scopeId;
        this.#originalOuter = outer;
    }
    checkFresh(key: ActivationKey, scopeId: number): void {
        if (
            key !== this.#ownerKey ||
            scopeId !== this.#scopeId ||
            this.outer !== this.#originalOuter ||
            this.#phase !== "fresh"
        ) {
            throw new Error("invalid fresh Script block activation");
        }
    }
    begin(key: ActivationKey, scopeId: number): void {
        this.checkFresh(key, scopeId);
        this.#phase = "started";
    }
    complete(key: ActivationKey, scopeId: number): void {
        if (key !== this.#ownerKey || scopeId !== this.#scopeId || this.#phase !== "started") {
            throw new Error("invalid started Script block activation");
        }
        this.#phase = "complete";
    }
}

export class CatchActivation extends ScriptDeclarativeEnvironment {
    readonly simpleParameter: boolean;
    #key: ActivationKey;
    #scope: number;
    #outer: ScriptEnvironment;
    #phase: "fresh" | "started" | "complete" = "fresh";
    constructor(
        key: ActivationKey,
        scope: number,
        outer: ScriptEnvironment,
        simpleParameter: boolean,
    ) {
        super(outer);
        this.#key = key;
        this.#scope = scope;
        this.#outer = outer;
        this.simpleParameter = simpleParameter;
    }
    begin(key: ActivationKey, scope: number): void {
        if (
            key !== this.#key ||
            scope !== this.#scope ||
            this.outer !== this.#outer ||
            this.#phase !== "fresh"
        ) {
            throw new Error("invalid fresh catch activation");
        }
        this.#phase = "started";
    }
    complete(key: ActivationKey, scope: number): void {
        if (
            key !== this.#key ||
            scope !== this.#scope ||
            this.outer !== this.#outer ||
            this.#phase !== "started"
        ) {
            throw new Error("invalid started catch activation");
        }
        this.#phase = "complete";
    }
}
