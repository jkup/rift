import { createArrayWithLength, defineResultElement } from "./array-create.js";
import { lengthOfArrayLike } from "./array-like.js";
import { numberToString } from "./conversion.js";
import { getIteratorFromMethod, iteratorStepValue, iteratorCloseOnThrow } from "./iterator.js";
import { toObject, type ObjectCompletion } from "./object-conversion.js";
import { wellKnownIterator } from "./symbols.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type GuestObject,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

function createTarget(
    receiver: Value,
    length: number | null,
    context: OperationContext,
    loc: Location,
): ObjectCompletion {
    if (receiver.kind === "object" && receiver.object.constructorSlot !== null) {
        if (context.construct === undefined) {
            throw new Error("Array.from construction unavailable");
        }
        const result = context.construct(
            receiver,
            length === null ? [] : [{ kind: "number", value: length }],
            receiver,
            loc,
        );
        if (result.type === "throw") {
            return result;
        }
        if (result.value.kind !== "object") {
            throw new Error("constructor result invariant");
        }
        return { type: "normal", value: result.value.object };
    }
    const allocation = context.tick(loc);
    if (allocation.type === "throw") {
        return allocation;
    }
    return createArrayWithLength(length === null ? 0 : length, context, loc);
}

function mapAndDefine(
    target: GuestObject,
    index: number,
    element: Value,
    mapper: Value,
    thisArg: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    let value = element;
    if (mapper.kind !== "undefined") {
        const mapped = context.call(
            mapper,
            thisArg,
            [element, { kind: "number", value: index }],
            loc,
        );
        if (mapped.type === "throw") {
            return mapped;
        }
        value = mapped.value;
    }
    return defineResultElement(
        target,
        index,
        value,
        context,
        loc,
        "Array.from cannot define element",
    );
}

function finish(
    target: GuestObject,
    length: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const resized = target.set("length", { kind: "number", value: length }, context, loc);
    return resized.type === "throw" ? resized : normal({ kind: "object", object: target });
}

function fromIterable(
    receiver: Value,
    items: Value,
    method: Value,
    mapper: Value,
    thisArg: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    // The iterator method is looked up before construction but called afterwards.
    const target = createTarget(receiver, null, context, loc);
    if (target.type === "throw") {
        return target;
    }
    const acquired = getIteratorFromMethod(items, method, context, loc);
    if (acquired.type === "throw") {
        return acquired;
    }
    const iterator = acquired.value;
    let k = 0;
    while (true) {
        if (k >= 9007199254740991) {
            return iteratorCloseOnThrow(
                iterator,
                languageFailure(context.realm, "TypeError", "Array.from exceeds safe length", loc),
                context,
                loc,
            );
        }
        const next = iteratorStepValue(iterator, context, loc);
        if (next.type === "throw") {
            return next;
        }
        if (next.done) {
            return finish(target.value, k, context, loc);
        }
        const defined = mapAndDefine(target.value, k, next.value, mapper, thisArg, context, loc);
        if (defined.type === "throw") {
            return iteratorCloseOnThrow(iterator, defined, context, loc);
        }
        k++;
    }
}

function fromArrayLike(
    receiver: Value,
    source: GuestObject,
    mapper: Value,
    thisArg: Value,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const length = lengthOfArrayLike(source, context, loc);
    if (length.type === "throw") {
        return length;
    }
    const target = createTarget(receiver, length.value, context, loc);
    if (target.type === "throw") {
        return target;
    }
    for (let k = 0; k < length.value; k++) {
        const step = context.tick(loc);
        if (step.type === "throw") {
            return step;
        }
        const element = source.internalGet(
            numberToString(k),
            { kind: "object", object: source },
            context,
            loc,
        );
        if (element.type === "throw") {
            return element;
        }
        const defined = mapAndDefine(target.value, k, element.value, mapper, thisArg, context, loc);
        if (defined.type === "throw") {
            return defined;
        }
    }
    return finish(target.value, length.value, context, loc);
}

export function arrayFrom(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const items = args.length === 0 ? UNDEFINED : args[0];
    const mapper = args.length < 2 ? UNDEFINED : args[1];
    const thisArg = args.length < 3 ? UNDEFINED : args[2];
    const mapping = mapper.kind !== "undefined";
    if (mapping && (mapper.kind !== "object" || mapper.object.callable === null)) {
        return languageFailure(
            context.realm,
            "TypeError",
            "Array.from mapper must be callable",
            loc,
        );
    }
    const boxed = toObject(items, context, loc);
    if (boxed.type === "throw") {
        return boxed;
    }
    const method = boxed.value.internalGet(wellKnownIterator, items, context, loc);
    if (method.type === "throw") {
        return method;
    }
    if (method.value.kind === "undefined" || method.value.kind === "null") {
        return fromArrayLike(receiver, boxed.value, mapper, thisArg, context, loc);
    }
    if (method.value.kind !== "object" || method.value.object.callable === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "Array.from iterator must be callable",
            loc,
        );
    }
    return fromIterable(receiver, items, method.value, mapper, thisArg, context, loc);
}
