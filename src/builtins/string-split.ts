import type { Realm } from "../realm.js";
import type { GuestArray } from "../array-object.js";
import type { Location } from "../syntax.js";
import { toPrimitive } from "../primitive-conversion.js";
import { numberToString, toUint32 } from "../conversion.js";
import {
    stringIndexOf,
    stringLength,
    stringSlice,
    stringUnit,
    type GuestString,
} from "../strings.js";
import { checkStringReceiver, coerceString } from "./string.js";
import { wellKnownSplit } from "../symbols.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";

function append(
    result: GuestArray,
    index: number,
    text: GuestString,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const tick = context.tick(loc);
    if (tick.type === "throw") {
        return tick;
    }
    const defined = result.defineOwnProperty(
        numberToString(index),
        {
            value: { kind: "string", value: text },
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
        throw new Error("fresh split array element invariant");
    }
    return normal();
}

function splitText(
    text: GuestString,
    separator: Value,
    count: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    // Separator coercion is observable even when the limit is zero.
    const search = coerceString(separator, context, loc);
    if (search.type === "throw") {
        return search;
    }
    const result = context.realm.createArray();
    if (count === 0) {
        return normal({ kind: "object", object: result });
    }
    if (separator.kind === "undefined") {
        const added = append(result, 0, text, context, loc);
        return added.type === "throw" ? added : normal({ kind: "object", object: result });
    }
    const length = stringLength(text);
    const separatorLength = stringLength(search.value);
    if (separatorLength === 0) {
        const end = Math.min(count, length);
        for (let index = 0; index < end; index++) {
            const added = append(result, index, stringUnit(text, index), context, loc);
            if (added.type === "throw") {
                return added;
            }
        }
    } else {
        let start = 0;
        for (let index = 0; index < count; index++) {
            const match = stringIndexOf(text, search.value, start);
            const added = append(
                result,
                index,
                stringSlice(text, start, match < 0 ? length : match),
                context,
                loc,
            );
            if (added.type === "throw") {
                return added;
            }
            if (match < 0) {
                break;
            }
            start = match + separatorLength;
        }
    }
    return normal({ kind: "object", object: result });
}

export function registerStringSplit(realm: Realm): void {
    realm.registerBuiltin(
        realm.stringPrototype,
        "split",
        2,
        (receiver, args, context, loc): ValueCompletion => {
            const checked = checkStringReceiver(receiver, context, loc);
            if (checked.type === "throw") {
                return checked;
            }
            const separator = args.length === 0 ? UNDEFINED : args[0];
            const limit = args.length < 2 ? UNDEFINED : args[1];
            // A custom splitter receives the original receiver and limit before any coercion.
            if (separator.kind === "object") {
                const object = separator.object;
                const method = object.internalGet(wellKnownSplit, separator, context, loc);
                if (method.type === "throw") {
                    return method;
                }
                if (method.value.kind !== "undefined" && method.value.kind !== "null") {
                    if (method.value.kind !== "object" || method.value.object.callable === null) {
                        return languageFailure(
                            context.realm,
                            "TypeError",
                            "split method is not callable",
                            loc,
                        );
                    }
                    return context.call(method.value, separator, [receiver, limit], loc);
                }
            }
            const text = coerceString(receiver, context, loc);
            if (text.type === "throw") {
                return text;
            }
            let count = 4294967295;
            if (limit.kind !== "undefined") {
                const primitiveLimit = toPrimitive(limit, "number", context, loc);
                if (primitiveLimit.type === "throw") {
                    return primitiveLimit;
                }
                const converted = toUint32(primitiveLimit.value, loc, context.realm);
                if (converted.type === "throw") {
                    return converted;
                }
                count = converted.value;
            }
            return splitText(text.value, separator, count, context, loc);
        },
    );
}
