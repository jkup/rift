import { createArrayWithLength } from "./array-create.js";
import { lengthOfArrayLike } from "./array-like.js";
import { createAsyncFromSyncIterator } from "./async-iterator.js";
import { numberToString } from "./conversion.js";
import { getIteratorFromMethod, type IteratorRecord } from "./iterator.js";
import { toObject } from "./object-conversion.js";
import {
    GuestPromise,
    intrinsicPromiseCapability,
    promiseResolve,
    fatalPromiseCompletion,
    isCallable,
    type PromiseCapability,
} from "./promise.js";
import { guestThrow } from "./script-completion.js";
import { wellKnownAsyncIterator, wellKnownIterator } from "./symbols.js";
import {
    normal,
    languageFailure,
    truthy,
    UNDEFINED,
    type GuestObject,
    type OperationContext,
    type Value,
    type ValueCompletion,
    type ThrowCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

type AwaitStage = "next" | "value" | "mapped" | "close";

function settle(
    capability: PromiseCapability,
    result: ValueCompletion,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (result.type === "throw" && fatalPromiseCompletion(result)) {
        return result;
    }
    return context.call(
        result.type === "throw" ? capability.reject : capability.resolve,
        UNDEFINED,
        [result.value],
        loc,
    );
}

// ECMA-262 Array.fromAsync: retain only guest values and continuation state.
// Each suspension uses intrinsic PromiseResolve/PerformPromiseThen, without an
// observable .then lookup or species construction on the awaited promise.
class ArrayFromAsync {
    private index = 0;
    private closing: ThrowCompletion | null = null;

    constructor(
        readonly target: GuestObject,
        readonly source: GuestObject,
        readonly iterator: IteratorRecord | null,
        readonly length: number,
        readonly mapper: Value,
        readonly thisArg: Value,
        readonly capability: PromiseCapability,
    ) {}

    private wait(
        value: Value,
        stage: AwaitStage,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        const constructor = context.realm.promiseConstructor;
        if (constructor === null) {
            throw new Error("Promise intrinsic unavailable");
        }
        const wrapped = promiseResolve(
            { kind: "object", object: constructor },
            value,
            context,
            loc,
        );
        if (wrapped.type === "throw") {
            return this.resume(stage, wrapped, context, loc);
        }
        if (wrapped.value.kind !== "object" || !(wrapped.value.object instanceof GuestPromise)) {
            throw new Error("intrinsic Promise required");
        }
        const fulfilled = context.realm.createBuiltin(
            "",
            1,
            (_receiver, args, active, site): ValueCompletion =>
                this.resume(stage, normal(args.length === 0 ? UNDEFINED : args[0]), active, site),
        );
        const rejected = context.realm.createBuiltin(
            "",
            1,
            (_receiver, args, active, site): ValueCompletion =>
                this.resume(
                    stage,
                    guestThrow(args.length === 0 ? UNDEFINED : args[0], site),
                    active,
                    site,
                ),
        );
        return wrapped.value.object.then(
            null,
            { kind: "object", object: fulfilled },
            { kind: "object", object: rejected },
            context,
            loc,
        );
    }

    private resume(
        stage: AwaitStage,
        result: ValueCompletion,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        if (result.type === "throw" && fatalPromiseCompletion(result)) {
            return result;
        }
        if (stage === "close") {
            if (this.closing === null) {
                throw new Error("close completion missing");
            }
            return settle(this.capability, this.closing, context, loc);
        }
        if (result.type === "throw") {
            return stage === "mapped"
                ? this.fail(result, context, loc)
                : settle(this.capability, result, context, loc);
        }
        if (stage === "next") {
            return this.nextResult(result.value, context, loc);
        }
        return stage === "value"
            ? this.map(result.value, context, loc)
            : this.define(result.value, context, loc);
    }

    private fail(
        failure: ThrowCompletion,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        if (fatalPromiseCompletion(failure)) {
            return failure;
        }
        const iterator = this.iterator;
        if (iterator === null) {
            return settle(this.capability, failure, context, loc);
        }
        this.closing = failure;
        const receiver: Value = { kind: "object", object: iterator.iterator };
        const method = iterator.iterator.internalGet("return", receiver, context, loc);
        if (method.type === "throw") {
            return settle(
                this.capability,
                fatalPromiseCompletion(method) ? method : failure,
                context,
                loc,
            );
        }
        if (method.value.kind === "undefined" || method.value.kind === "null") {
            return settle(this.capability, failure, context, loc);
        }
        const result = context.call(method.value, receiver, [], loc);
        if (result.type === "throw") {
            return settle(
                this.capability,
                fatalPromiseCompletion(result) ? result : failure,
                context,
                loc,
            );
        }
        return this.wait(result.value, "close", context, loc);
    }

    private finish(context: OperationContext, loc: Location): ValueCompletion {
        const length = this.target.set(
            "length",
            { kind: "number", value: this.index },
            context,
            loc,
        );
        return settle(
            this.capability,
            length.type === "throw" ? length : normal({ kind: "object", object: this.target }),
            context,
            loc,
        );
    }

    advance(context: OperationContext, loc: Location): ValueCompletion {
        const step = context.tick(loc);
        if (step.type === "throw") {
            return step;
        }
        const iterator = this.iterator;
        if (iterator !== null) {
            if (this.index >= 9007199254740991) {
                return this.fail(
                    languageFailure(
                        context.realm,
                        "TypeError",
                        "Array.fromAsync exceeds safe length",
                        loc,
                    ),
                    context,
                    loc,
                );
            }
            const next = context.call(
                iterator.nextMethod,
                { kind: "object", object: iterator.iterator },
                [],
                loc,
            );
            return next.type === "throw"
                ? settle(this.capability, next, context, loc)
                : this.wait(next.value, "next", context, loc);
        }
        if (this.index >= this.length) {
            return this.finish(context, loc);
        }
        const value = this.source.internalGet(
            numberToString(this.index),
            { kind: "object", object: this.source },
            context,
            loc,
        );
        return value.type === "throw"
            ? settle(this.capability, value, context, loc)
            : this.wait(value.value, "value", context, loc);
    }

    private nextResult(result: Value, context: OperationContext, loc: Location): ValueCompletion {
        if (result.kind !== "object") {
            return settle(
                this.capability,
                languageFailure(
                    context.realm,
                    "TypeError",
                    "iterator result must be an object",
                    loc,
                ),
                context,
                loc,
            );
        }
        const done = result.object.internalGet("done", result, context, loc);
        if (done.type === "throw") {
            return settle(this.capability, done, context, loc);
        }
        if (truthy(done.value)) {
            return this.finish(context, loc);
        }
        const value = result.object.internalGet("value", result, context, loc);
        return value.type === "throw"
            ? settle(this.capability, value, context, loc)
            : this.map(value.value, context, loc);
    }

    private map(value: Value, context: OperationContext, loc: Location): ValueCompletion {
        if (this.mapper.kind === "undefined") {
            return this.define(value, context, loc);
        }
        const mapped = context.call(
            this.mapper,
            this.thisArg,
            [value, { kind: "number", value: this.index }],
            loc,
        );
        return mapped.type === "throw"
            ? this.fail(mapped, context, loc)
            : this.wait(mapped.value, "mapped", context, loc);
    }

    private define(value: Value, context: OperationContext, loc: Location): ValueCompletion {
        const defined = this.target.defineOwnProperty(
            numberToString(this.index),
            { value, writable: true, enumerable: true, configurable: true },
            context,
            loc,
        );
        if (defined.type === "throw") {
            return this.fail(defined, context, loc);
        }
        if (!defined.value) {
            return this.fail(
                languageFailure(
                    context.realm,
                    "TypeError",
                    "Array.fromAsync cannot define element",
                    loc,
                ),
                context,
                loc,
            );
        }
        this.index++;
        return this.advance(context, loc);
    }
}

function createTarget(
    receiver: Value,
    length: number | null,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind === "object" && receiver.object.constructorSlot !== null) {
        if (context.construct === undefined) {
            throw new Error("Array.fromAsync construction unavailable");
        }
        return context.construct(
            receiver,
            length === null ? [] : [{ kind: "number", value: length }],
            receiver,
            loc,
        );
    }
    const made = createArrayWithLength(length === null ? 0 : length, context, loc);
    return made.type === "throw" ? made : normal({ kind: "object", object: made.value });
}

function start(
    receiver: Value,
    args: Value[],
    capability: PromiseCapability,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const items = args.length === 0 ? UNDEFINED : args[0];
    const mapper = args.length < 2 ? UNDEFINED : args[1];
    if (mapper.kind !== "undefined" && !isCallable(mapper)) {
        return languageFailure(
            context.realm,
            "TypeError",
            "Array.fromAsync mapper must be callable",
            loc,
        );
    }
    const boxed = toObject(items, context, loc);
    if (boxed.type === "throw") {
        return boxed;
    }
    let method = boxed.value.internalGet(wellKnownAsyncIterator, items, context, loc);
    if (method.type === "throw") {
        return method;
    }
    const sync = method.value.kind === "undefined" || method.value.kind === "null";
    if (sync) {
        method = boxed.value.internalGet(wellKnownIterator, items, context, loc);
        if (method.type === "throw") {
            return method;
        }
    }
    let iterator: IteratorRecord | null = null;
    if (method.value.kind !== "undefined" && method.value.kind !== "null") {
        const acquired = getIteratorFromMethod(items, method.value, context, loc);
        if (acquired.type === "throw") {
            return acquired;
        }
        const wrapped = sync ? createAsyncFromSyncIterator(acquired.value, context, loc) : acquired;
        if (wrapped.type === "throw") {
            return wrapped;
        }
        iterator = wrapped.value;
    }
    const length =
        iterator === null
            ? lengthOfArrayLike(boxed.value, context, loc)
            : { type: "normal" as const, value: 0 };
    if (length.type === "throw") {
        return length;
    }
    const made = createTarget(receiver, iterator === null ? length.value : null, context, loc);
    if (made.type === "throw") {
        return made;
    }
    if (made.value.kind !== "object") {
        throw new Error("constructor result invariant");
    }
    return new ArrayFromAsync(
        made.value.object,
        boxed.value,
        iterator,
        length.value,
        mapper,
        args.length < 3 ? UNDEFINED : args[2],
        capability,
    ).advance(context, loc);
}

export function arrayFromAsync(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const capability = intrinsicPromiseCapability(context.realm);
    const result = start(receiver, args, capability, context, loc);
    if (result.type === "throw") {
        const rejected = settle(capability, result, context, loc);
        if (rejected.type === "throw") {
            return rejected;
        }
    }
    return normal(capability.promise);
}
