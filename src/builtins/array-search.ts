import type { Realm } from "../realm.js";
import { toObject } from "../object-conversion.js";
import { lengthOfArrayLike, toClampedIndex } from "../array-like.js";
import { toPrimitive } from "../primitive-conversion.js";
import { numberToString, toIntegerOrInfinity } from "../conversion.js";
import { equal, sameValueZero, normal, UNDEFINED, type Value } from "../runtime.js";

export function registerArraySearch(realm: Realm): void {
    realm.registerBuiltin(realm.arrayPrototype, "at", 1, (receiver, args, context, loc) => {
        const boxed = toObject(receiver, context, loc);
        if (boxed.type === "throw") {
            return boxed;
        }
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const length = lengthOfArrayLike(boxed.value, context, loc);
        if (length.type === "throw") {
            return length;
        }
        const primitive = toPrimitive(
            args.length === 0 ? UNDEFINED : args[0],
            "number",
            context,
            loc,
        );
        if (primitive.type === "throw") {
            return primitive;
        }
        const relative = toIntegerOrInfinity(primitive.value, loc, context.realm);
        if (relative.type === "throw") {
            return relative;
        }
        const index = relative.value < 0 ? length.value + relative.value : relative.value;
        if (index < 0 || index >= length.value) {
            return normal();
        }
        return boxed.value.internalGet(
            numberToString(index),
            { kind: "object", object: boxed.value },
            context,
            loc,
        );
    });
    realm.registerBuiltin(realm.arrayPrototype, "indexOf", 1, (receiver, args, context, loc) => {
        const boxed = toObject(receiver, context, loc);
        if (boxed.type === "throw") {
            return boxed;
        }
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const length = lengthOfArrayLike(boxed.value, context, loc);
        if (length.type === "throw") {
            return length;
        }
        if (length.value === 0) {
            return normal({ kind: "number", value: -1 });
        }
        const start = toClampedIndex(
            args.length > 1 ? args[1] : UNDEFINED,
            length.value,
            context,
            loc,
        );
        if (start.type === "throw") {
            return start;
        }
        const search = args.length > 0 ? args[0] : UNDEFINED;
        for (let index = start.value; index < length.value; index++) {
            const iteration = context.tick(loc);
            if (iteration.type === "throw") {
                return iteration;
            }
            const key = numberToString(index);
            const present = boxed.value.internalHasProperty(key, loc, context);
            if (present.type === "throw") {
                return present;
            }
            if (!present.value) {
                continue;
            }
            const element = boxed.value.internalGet(
                key,
                { kind: "object", object: boxed.value },
                context,
                loc,
            );
            if (element.type === "throw") {
                return element;
            }
            if (equal(search, element.value)) {
                return normal({ kind: "number", value: index });
            }
        }
        return normal({ kind: "number", value: -1 });
    });
    realm.registerBuiltin(realm.arrayPrototype, "includes", 1, (receiver, args, context, loc) => {
        const boxed = toObject(receiver, context, loc);
        if (boxed.type === "throw") {
            return boxed;
        }
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const length = lengthOfArrayLike(boxed.value, context, loc);
        if (length.type === "throw") {
            return length;
        }
        if (length.value === 0) {
            return normal({ kind: "boolean", value: false });
        }
        const start = toClampedIndex(
            args.length > 1 ? args[1] : UNDEFINED,
            length.value,
            context,
            loc,
        );
        if (start.type === "throw") {
            return start;
        }
        const search = args.length > 0 ? args[0] : UNDEFINED;
        for (let index = start.value; index < length.value; index++) {
            const iteration = context.tick(loc);
            if (iteration.type === "throw") {
                return iteration;
            }
            const element = boxed.value.internalGet(
                numberToString(index),
                { kind: "object", object: boxed.value },
                context,
                loc,
            );
            if (element.type === "throw") {
                return element;
            }
            if (sameValueZero(search, element.value)) {
                return normal({ kind: "boolean", value: true });
            }
        }
        return normal({ kind: "boolean", value: false });
    });
    realm.registerBuiltin(
        realm.arrayPrototype,
        "lastIndexOf",
        1,
        (receiver, args, context, loc) => {
            const boxed = toObject(receiver, context, loc);
            if (boxed.type === "throw") {
                return boxed;
            }
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            const length = lengthOfArrayLike(boxed.value, context, loc);
            if (length.type === "throw") {
                return length;
            }
            if (length.value === 0) {
                return normal({ kind: "number", value: -1 });
            }
            let start = length.value - 1;
            if (args.length > 1) {
                const primitive = toPrimitive(args[1], "number", context, loc);
                if (primitive.type === "throw") {
                    return primitive;
                }
                const relative = toIntegerOrInfinity(primitive.value, loc, context.realm);
                if (relative.type === "throw") {
                    return relative;
                }
                start =
                    relative.value < 0
                        ? length.value + relative.value
                        : Math.min(relative.value, start);
            }
            const search = args.length > 0 ? args[0] : UNDEFINED;
            const object: Value = { kind: "object", object: boxed.value };
            for (let index = start; index >= 0; index--) {
                const iteration = context.tick(loc);
                if (iteration.type === "throw") {
                    return iteration;
                }
                const key = numberToString(index);
                const present = boxed.value.internalHasProperty(key, loc, context);
                if (present.type === "throw") {
                    return present;
                }
                if (!present.value) {
                    continue;
                }
                const element = boxed.value.internalGet(key, object, context, loc);
                if (element.type === "throw") {
                    return element;
                }
                if (equal(search, element.value)) {
                    return normal({ kind: "number", value: index });
                }
            }
            return normal({ kind: "number", value: -1 });
        },
    );
}
