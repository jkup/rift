import type { Realm } from "../realm.js";
import { arrayLikeReceiver, readPresentElement, toRelativeIndex } from "../array-like.js";
import { numberToString } from "../conversion.js";
import {
    equal,
    sameValueZero,
    normal,
    UNDEFINED,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function at(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = arrayLikeReceiver(receiver, context, loc);
    if (source.type === "throw") {
        return source;
    }
    const index = toRelativeIndex(
        args.length === 0 ? UNDEFINED : args[0],
        source.length,
        context,
        loc,
    );
    if (index.type === "throw") {
        return index;
    }
    if (index.value < 0 || index.value >= source.length) {
        return normal();
    }
    return source.object.internalGet(
        numberToString(index.value),
        { kind: "object", object: source.object },
        context,
        loc,
    );
}

function searchElements(
    method: "indexOf" | "includes" | "lastIndexOf",
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const source = arrayLikeReceiver(receiver, context, loc);
    if (source.type === "throw") {
        return source;
    }
    const { object, length } = source;
    const missing: Value =
        method === "includes" ? { kind: "boolean", value: false } : { kind: "number", value: -1 };
    if (length === 0) {
        return normal(missing);
    }
    // For lastIndexOf an omitted fromIndex starts at the end, but an explicit
    // undefined starts at zero. Coerce only after capturing a nonzero length.
    const reverse = method === "lastIndexOf";
    let start = reverse ? length - 1 : 0;
    if (args.length > 1) {
        const from = toRelativeIndex(args[1], length, context, loc);
        if (from.type === "throw") {
            return from;
        }
        start = reverse ? Math.min(from.value, length - 1) : Math.max(from.value, 0);
    }
    const search = args.length > 0 ? args[0] : UNDEFINED;
    const direction = reverse ? -1 : 1;
    for (let index = start; index >= 0 && index < length; index += direction) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const key = numberToString(index);
        if (method === "includes") {
            // includes reads through holes and compares with SameValueZero.
            const element = object.internalGet(key, { kind: "object", object }, context, loc);
            if (element.type === "throw") {
                return element;
            }
            if (sameValueZero(search, element.value)) {
                return normal({ kind: "boolean", value: true });
            }
            continue;
        }
        const element = readPresentElement(object, key, context, loc);
        if (element.type === "throw") {
            return element;
        }
        if (element.value !== null && equal(search, element.value)) {
            return normal({ kind: "number", value: index });
        }
    }
    return normal(missing);
}

export function registerArraySearch(realm: Realm): void {
    // As with reverse, a direct function reference inserts a dynamic this adapter.
    realm.registerBuiltin(realm.arrayPrototype, "at", 1, (receiver, args, context, loc) =>
        at(receiver, args, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "indexOf", 1, (receiver, args, context, loc) =>
        searchElements("indexOf", receiver, args, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "includes", 1, (receiver, args, context, loc) =>
        searchElements("includes", receiver, args, context, loc),
    );
    realm.registerBuiltin(realm.arrayPrototype, "lastIndexOf", 1, (receiver, args, context, loc) =>
        searchElements("lastIndexOf", receiver, args, context, loc),
    );
}
