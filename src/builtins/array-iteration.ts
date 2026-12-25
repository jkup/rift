import type { Realm } from "../realm.js";
import { toObject } from "../object-conversion.js";
import { arrayLikeReceiver, readPresentElement } from "../array-like.js";
import { defineResultElement } from "../array-create.js";
import { arraySpeciesCreate } from "../array-species.js";
import { mapObject } from "../array-map.js";
import { numberToString } from "../conversion.js";
import {
    languageFailure,
    normal,
    truthy,
    UNDEFINED,
    type GuestObject,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function visitElements(
    method: "forEach" | "filter",
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = arrayLikeReceiver(receiver, context, loc);
    if (source.type === "throw") {
        return source;
    }
    const callback = args.length === 0 ? UNDEFINED : args[0];
    if (callback.kind !== "object" || callback.object.callable === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "Array.prototype." + method + " callback is not callable",
            loc,
        );
    }
    let result: GuestObject | null = null;
    if (method === "filter") {
        const created = arraySpeciesCreate(source.object, 0, "filter", context, loc);
        if (created.type === "throw") {
            return created;
        }
        result = created.value;
    }
    const thisArg = args.length < 2 ? UNDEFINED : args[1];
    const input: Value = { kind: "object", object: source.object };
    let nextIndex = 0;
    for (let index = 0; index < source.length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const element = readPresentElement(source.object, numberToString(index), context, loc);
        if (element.type === "throw") {
            return element;
        }
        if (element.value === null) {
            continue;
        }
        const called = context.call(
            callback,
            thisArg,
            [element.value, { kind: "number", value: index }, input],
            loc,
        );
        if (called.type === "throw") {
            return called;
        }
        if (result === null || !truthy(called.value)) {
            continue;
        }
        // The callback may have replaced or deleted the element we just read.
        const defined = defineResultElement(
            result,
            nextIndex,
            element.value,
            context,
            loc,
            "filter cannot define result element",
        );
        if (defined.type === "throw") {
            return defined;
        }
        nextIndex++;
    }
    return result === null ? normal() : normal({ kind: "object", object: result });
}

export function registerScriptArrayIteration(realm: Realm): void {
    realm.registerBuiltin(realm.arrayPrototype, "map", 1, (receiver, args, context, loc) => {
        const object = toObject(receiver, context, loc);
        if (object.type === "throw") {
            return object;
        }
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        return mapObject(
            object.value,
            args.length === 0 ? UNDEFINED : args[0],
            args.length < 2 ? UNDEFINED : args[1],
            context,
            loc,
        );
    });
    realm.registerBuiltin(realm.arrayPrototype, "forEach", 1, (receiver, args, context, loc) =>
        visitElements("forEach", receiver, args, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "filter", 1, (receiver, args, context, loc) =>
        visitElements("filter", receiver, args, context, loc),
    );
}
