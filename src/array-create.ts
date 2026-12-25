import { numberToString } from "./conversion.js";
import type { GuestArray } from "./array-object.js";
import {
    languageFailure,
    normal,
    type GuestObject,
    type Value,
    type ValueCompletion,
    type OperationContext,
    type ThrowCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";
import type { Realm } from "./realm.js";

export type ArrayCompletion = { type: "normal"; value: GuestArray } | ThrowCompletion;

// A species constructor can return a proxy or a non-extensible object. Define
// an own data property directly, bypassing any inherited indexed setter.
export function defineResultElement(
    target: GuestObject,
    index: number,
    value: Value,
    context: OperationContext,
    loc: Location,
    failureMessage = "cannot define result element",
): ValueCompletion {
    const defined = target.defineOwnProperty(
        numberToString(index),
        { value, writable: true, enumerable: true, configurable: true },
        context,
        loc,
    );
    if (defined.type === "throw") {
        return defined;
    }
    return defined.value
        ? normal()
        : languageFailure(context.realm, "TypeError", failureMessage, loc);
}

export function createArrayWithLength(
    length: number,
    context: OperationContext,
    loc: Location,
): ArrayCompletion {
    if (length > 4294967295) {
        return languageFailure(
            context.realm,
            "RangeError",
            "result length exceeds array limit",
            loc,
        );
    }
    const result = context.realm.createArray();
    const initialized = result.defineOwnProperty(
        "length",
        { value: { kind: "number", value: length } },
        context,
        loc,
    );
    if (initialized.type === "throw" || !initialized.value) {
        throw new Error("fresh array length invariant");
    }
    return { type: "normal", value: result };
}

export function arrayFromList(
    values: Value[],
    context: OperationContext,
    loc: Location,
    realm: Realm = context.realm,
): ValueCompletion {
    const allocation = context.tick(loc);
    if (allocation.type === "throw") {
        return allocation;
    }
    const array = realm.createArray();
    for (let i = 0; i < values.length; i++) {
        const step = context.tick(loc);
        if (step.type === "throw") {
            return step;
        }
        const defined = array.defineOwnProperty(
            numberToString(i),
            {
                value: values[i],
                writable: true,
                enumerable: true,
                configurable: true,
            },
            context,
            loc,
        );
        if (defined.type === "throw") {
            return defined;
        }
        if (!defined.value) {
            throw new Error("fresh array definition failed");
        }
    }
    return normal({ kind: "object", object: array });
}
