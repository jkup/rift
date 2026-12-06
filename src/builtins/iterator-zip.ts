// Algorithm: https://tc39.es/proposal-joint-iteration/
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
    getIterator,
    iteratorStepValue,
    iteratorCloseNormally,
    type IteratorRecord,
} from "../iterator.js";
import { getIteratorFlattenable } from "./iterator-from.js";
import { closeIterators } from "./iterator-helper.js";
import { ZipHelper, advanceZip, type ZipMode } from "./iterator-zip-state.js";

type ZipOptions = { mode: ZipMode; padding: Value };
function options(
    input: Value,
    context: OperationContext,
    loc: Location,
): { type: "normal"; value: ZipOptions } | ThrowCompletion {
    if (input.kind === "undefined") {
        return { type: "normal", value: { mode: "shortest", padding: UNDEFINED } };
    }
    if (input.kind !== "object") {
        return languageFailure(context.realm, "TypeError", "zip options must be an object", loc);
    }
    const mode = input.object.internalGet("mode", input, context, loc);
    if (mode.type === "throw") {
        return mode;
    }
    let value = "shortest";
    if (mode.value.kind !== "undefined") {
        value = mode.value.kind === "string" ? mode.value.value : "";
    }
    if (value !== "shortest" && value !== "longest" && value !== "strict") {
        return languageFailure(context.realm, "TypeError", "invalid zip mode", loc);
    }
    let padding: Value = UNDEFINED;
    if (value === "longest") {
        const found = input.object.internalGet("padding", input, context, loc);
        if (found.type === "throw") {
            return found;
        }
        padding = found.value;
        if (padding.kind !== "undefined" && padding.kind !== "object") {
            return languageFailure(
                context.realm,
                "TypeError",
                "zip padding must be an object",
                loc,
            );
        }
    }
    return { type: "normal", value: { mode: value, padding } };
}
function acquireList(
    input: Value,
    iters: IteratorRecord[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const outer = getIterator(input, context, loc);
    if (outer.type === "throw") {
        return outer;
    }
    while (true) {
        const step = iteratorStepValue(outer.value, context, loc);
        if (step.type === "throw") {
            return closeIterators(iters, step, context, loc);
        }
        if (step.done) {
            return normal();
        }
        const acquired = getIteratorFlattenable(step.value, context, loc, false);
        if (acquired.type === "throw") {
            return closeIterators([outer.value, ...iters], acquired, context, loc);
        }
        iters.push(acquired.value);
    }
}
function acquireKeyed(
    input: GuestObject,
    iters: IteratorRecord[],
    keys: PropertyKey[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const all = input.internalOwnPropertyKeys(context, loc);
    if (all.type === "throw") {
        return all;
    }
    for (const key of all.value) {
        const desc = input.internalGetOwnProperty(key, context, loc);
        if (desc.type === "throw") {
            return closeIterators(iters, desc, context, loc);
        }
        if (desc.value === undefined || !desc.value.enumerable) {
            continue;
        }
        const value = input.internalGet(key, { kind: "object", object: input }, context, loc);
        if (value.type === "throw") {
            return closeIterators(iters, value, context, loc);
        }
        if (value.value.kind === "undefined") {
            continue;
        }
        keys.push(key);
        const acquired = getIteratorFlattenable(value.value, context, loc, false);
        if (acquired.type === "throw") {
            return closeIterators(iters, acquired, context, loc);
        }
        iters.push(acquired.value);
    }
    return normal();
}
function padList(
    input: Value,
    count: number,
    padding: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const iter = getIterator(input, context, loc);
    if (iter.type === "throw") {
        return iter;
    }
    let done = false;
    for (let i = 0; i < count; i++) {
        if (done) {
            padding.push(UNDEFINED);
            continue;
        }
        const step = iteratorStepValue(iter.value, context, loc);
        if (step.type === "throw") {
            return step;
        }
        done = step.done;
        padding.push(done ? UNDEFINED : step.value);
    }
    return done ? normal() : iteratorCloseNormally(iter.value, context, loc);
}
function pad(
    input: Value,
    iters: IteratorRecord[],
    keys: PropertyKey[] | null,
    padding: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (input.kind === "undefined") {
        for (let i = 0; i < iters.length; i++) {
            padding.push(UNDEFINED);
        }
        return normal();
    }
    if (keys === null) {
        return padList(input, iters.length, padding, context, loc);
    }
    if (input.kind !== "object") {
        throw new Error("padding object invariant");
    }
    for (const key of keys) {
        const value = input.object.internalGet(key, input, context, loc);
        if (value.type === "throw") {
            return value;
        }
        padding.push(value.value);
    }
    return normal();
}
export function registerIteratorZip(
    realm: Realm,
    constructor: GuestObject,
    proto: GuestObject,
): void {
    const resume = realm.createBuiltin("", 0, (receiver, args, context, loc): ValueCompletion => {
        if (receiver.kind !== "object" || !(receiver.object instanceof ZipHelper)) {
            throw new Error("zip helper invariant");
        }
        return advanceZip(
            receiver.object,
            args[0].kind === "boolean" && args[0].value,
            context,
            loc,
        );
    });
    for (const name of ["zip", "zipKeyed"]) {
        realm.registerBuiltin(
            constructor,
            name,
            1,
            (_receiver, args, context, loc): ValueCompletion => {
                const input = args.length === 0 ? UNDEFINED : args[0];
                if (input.kind !== "object") {
                    return languageFailure(
                        context.realm,
                        "TypeError",
                        "zip input must be an object",
                        loc,
                    );
                }
                const opts = options(args.length < 2 ? UNDEFINED : args[1], context, loc);
                if (opts.type === "throw") {
                    return opts;
                }
                const iters: IteratorRecord[] = [],
                    padding: Value[] = [];
                const keys: PropertyKey[] | null = name === "zipKeyed" ? [] : null;
                const acquired =
                    keys === null
                        ? acquireList(input, iters, context, loc)
                        : acquireKeyed(input.object, iters, keys, context, loc);
                if (acquired.type === "throw") {
                    return acquired;
                }
                if (opts.value.mode === "longest") {
                    const padded = pad(opts.value.padding, iters, keys, padding, context, loc);
                    if (padded.type === "throw") {
                        return closeIterators(iters, padded, context, loc);
                    }
                }
                return normal({
                    kind: "object",
                    object: new ZipHelper(proto, resume, iters, opts.value.mode, padding, keys),
                });
            },
        );
    }
}
