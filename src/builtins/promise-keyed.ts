// Algorithm: https://tc39.es/proposal-await-dictionary/
import type { Realm } from "../realm.js";
import type { Location } from "../syntax.js";
import {
    GuestObject,
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type PropertyKey,
    type Value,
    type ValueCompletion,
    type ThrowCompletion,
} from "../runtime.js";
import {
    newPromiseCapability,
    isCallable,
    fatalPromiseCompletion,
    type PromiseCapability,
} from "../promise.js";
import { invoke } from "../invoke.js";

type Entry = { key: PropertyKey; value: Value };
type Aggregation = {
    entries: Entry[];
    remaining: number;
    settled: boolean;
    capability: PromiseCapability;
};
function reject(
    failure: ThrowCompletion,
    capability: PromiseCapability,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (fatalPromiseCompletion(failure)) {
        return failure;
    }
    const rejected = context.call(capability.reject, UNDEFINED, [failure.value], loc);
    return rejected.type === "throw" ? rejected : normal(capability.promise);
}
function finish(state: Aggregation, context: OperationContext, loc: Location): ValueCompletion {
    const object = new GuestObject(null);
    for (const entry of state.entries) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        object.bootstrapDefine(entry.key, {
            value: entry.value,
            writable: true,
            enumerable: true,
            configurable: true,
        });
    }
    return context.call(state.capability.resolve, UNDEFINED, [{ kind: "object", object }], loc);
}
function element(
    state: Aggregation,
    index: number,
    rejected: boolean,
    called: { value: boolean },
    realm: Realm,
): Value {
    const handler = realm.createBuiltin("", 1, (_receiver, args, context, loc): ValueCompletion => {
        if (called.value) {
            return normal();
        }
        called.value = true;
        const value = args.length === 0 ? UNDEFINED : args[0];
        let result = value;
        if (state.settled) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            const object = context.realm.createObject();
            object.bootstrapDefine("status", {
                value: { kind: "string", value: rejected ? "rejected" : "fulfilled" },
                writable: true,
                enumerable: true,
                configurable: true,
            });
            object.bootstrapDefine(rejected ? "reason" : "value", {
                value,
                writable: true,
                enumerable: true,
                configurable: true,
            });
            result = { kind: "object", object };
        }
        const entry = state.entries[index];
        entry.value = result;
        state.remaining--;
        return state.remaining === 0 ? finish(state, context, loc) : normal();
    });
    return { kind: "object", object: handler };
}
function perform(
    input: GuestObject,
    ctor: Value,
    resolve: Value,
    state: Aggregation,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const keys = input.internalOwnPropertyKeys(context, loc);
    if (keys.type === "throw") {
        return keys;
    }
    for (const key of keys.value) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const desc = input.internalGetOwnProperty(key, context, loc);
        if (desc.type === "throw") {
            return desc;
        }
        if (desc.value === undefined || !desc.value.enumerable) {
            continue;
        }
        const value = input.internalGet(key, { kind: "object", object: input }, context, loc);
        if (value.type === "throw") {
            return value;
        }
        const index = state.entries.length;
        state.entries.push({ key, value: UNDEFINED });
        const next = context.call(resolve, ctor, [value.value], loc);
        if (next.type === "throw") {
            return next;
        }
        const called = { value: false };
        const fulfilled = element(state, index, false, called, context.realm);
        const rejected = state.settled
            ? element(state, index, true, called, context.realm)
            : state.capability.reject;
        state.remaining++;
        const invoked = invoke(next.value, "then", [fulfilled, rejected], context, loc);
        if (invoked.type === "throw") {
            return invoked;
        }
    }
    state.remaining--;
    return state.remaining === 0 ? finish(state, context, loc) : normal();
}
export function registerKeyedPromises(realm: Realm, constructor: GuestObject): void {
    for (const name of ["allKeyed", "allSettledKeyed"]) {
        realm.registerBuiltin(
            constructor,
            name,
            1,
            (receiver, args, context, loc): ValueCompletion => {
                const capability = newPromiseCapability(receiver, context, loc);
                if (capability.type === "throw") {
                    return capability;
                }
                if (receiver.kind !== "object") {
                    throw new Error("Promise constructor invariant");
                }
                const resolve = receiver.object.internalGet("resolve", receiver, context, loc);
                if (resolve.type === "throw") {
                    return reject(resolve, capability.value, context, loc);
                }
                if (!isCallable(resolve.value)) {
                    return reject(
                        languageFailure(
                            context.realm,
                            "TypeError",
                            "Promise resolve is not callable",
                            loc,
                        ),
                        capability.value,
                        context,
                        loc,
                    );
                }
                const input = args.length === 0 ? UNDEFINED : args[0];
                if (input.kind !== "object") {
                    return reject(
                        languageFailure(
                            context.realm,
                            "TypeError",
                            "keyed promises require an object",
                            loc,
                        ),
                        capability.value,
                        context,
                        loc,
                    );
                }
                const state: Aggregation = {
                    entries: [],
                    remaining: 1,
                    settled: name === "allSettledKeyed",
                    capability: capability.value,
                };
                const result = perform(input.object, receiver, resolve.value, state, context, loc);
                return result.type === "throw"
                    ? reject(result, capability.value, context, loc)
                    : normal(capability.value.promise);
            },
        );
    }
}
