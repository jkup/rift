import {
    UNDEFINED,
    type GuestObject,
    type OperationContext,
    type PropertyKey,
    type ThrowCompletion,
    type Value,
} from "./runtime.js";
import type { Location } from "./syntax.js";

type EnumerationStep = { type: "normal"; done: boolean; value: Value } | ThrowCompletion;

export class ForInEnumerator {
    #object: GuestObject | null;
    #keys: PropertyKey[] | null = null;
    #index = 0;
    #visited = new Set<string>();
    constructor(object: GuestObject) {
        this.#object = object;
    }
    next(context: OperationContext, loc: Location): EnumerationStep {
        while (this.#object !== null) {
            const step = context.tick(loc);
            if (step.type === "throw") {
                return step;
            }
            if (this.#keys === null) {
                const keys = this.#object.internalOwnPropertyKeys(context, loc);
                if (keys.type === "throw") {
                    return keys;
                }
                this.#keys = keys.value;
                this.#index = 0;
            }
            while (this.#index < this.#keys.length) {
                const scan = context.tick(loc);
                if (scan.type === "throw") {
                    return scan;
                }
                const key = this.#keys[this.#index++];
                if (typeof key !== "string" || this.#visited.has(key)) {
                    continue;
                }
                const descriptorResult = this.#object.internalGetOwnProperty(key, context, loc);
                if (descriptorResult.type === "throw") {
                    return descriptorResult;
                }
                const descriptor = descriptorResult.value;
                if (descriptor === undefined) {
                    continue;
                }
                this.#visited.add(key);
                if (descriptor.enumerable) {
                    return { type: "normal", done: false, value: { kind: "string", value: key } };
                }
            }
            const parent = this.#object.internalGetPrototypeOf(context, loc);
            if (parent.type === "throw") {
                return parent;
            }
            this.#object = parent.value;
            this.#keys = null;
        }
        return { type: "normal", done: true, value: UNDEFINED };
    }
}
