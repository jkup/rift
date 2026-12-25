import type { Realm } from "../realm.js";
import { createTypedArrayFromConstructor } from "../typed-array-operations.js";
import { getIteratorFromMethod, iteratorStepValue } from "../iterator.js";
import { toObject } from "../object-conversion.js";
import { lengthOfArrayLike } from "../array-like.js";
import { wellKnownIterator } from "../symbols.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type Value,
    type ValueCompletion,
    type GuestObject,
    type OperationContext,
    type ThrowCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

type SourceCompletion =
    | { type: "normal"; object: GuestObject; values: Value[] | null; length: number }
    | ThrowCompletion;

function fromSource(source: Value, context: OperationContext, loc: Location): SourceCompletion {
    const boxed = toObject(source, context, loc);
    if (boxed.type === "throw") {
        return boxed;
    }
    const method = boxed.value.internalGet(wellKnownIterator, source, context, loc);
    if (method.type === "throw") {
        return method;
    }
    if (method.value.kind === "undefined" || method.value.kind === "null") {
        const arrayLike = toObject(source, context, loc);
        if (arrayLike.type === "throw") {
            return arrayLike;
        }
        const length = lengthOfArrayLike(arrayLike.value, context, loc);
        if (length.type === "throw") {
            return length;
        }
        return { type: "normal", object: arrayLike.value, values: null, length: length.value };
    }
    const iterator = getIteratorFromMethod(source, method.value, context, loc);
    if (iterator.type === "throw") {
        return iterator;
    }
    const values: Value[] = [];
    while (true) {
        const next = iteratorStepValue(iterator.value, context, loc);
        if (next.type === "throw") {
            return next;
        }
        if (next.done) {
            break;
        }
        values.push(next.value);
    }
    return { type: "normal", object: boxed.value, values, length: values.length };
}

function typedArrayFrom(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || receiver.object.constructorSlot === null) {
        return languageFailure(context.realm, "TypeError", "typed array constructor required", loc);
    }
    const mapper = args.length < 2 ? UNDEFINED : args[1];
    const thisArg = args.length < 3 ? UNDEFINED : args[2];
    if (
        mapper.kind !== "undefined" &&
        (mapper.kind !== "object" || mapper.object.callable === null)
    ) {
        return languageFailure(
            context.realm,
            "TypeError",
            "typed array mapper is not callable",
            loc,
        );
    }
    const source = fromSource(args.length === 0 ? UNDEFINED : args[0], context, loc);
    if (source.type === "throw") {
        return source;
    }
    const target = createTypedArrayFromConstructor(
        receiver,
        [{ kind: "number", value: source.length }],
        context,
        loc,
        "write",
    );
    if (target.type === "throw") {
        return target;
    }
    for (let index = 0; index < source.length; index++) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const value =
            source.values === null
                ? source.object.internalGet(
                      String(index),
                      { kind: "object", object: source.object },
                      context,
                      loc,
                  )
                : normal(source.values[index]);
        if (value.type === "throw") {
            return value;
        }
        const mapped =
            mapper.kind === "undefined"
                ? value
                : context.call(
                      mapper,
                      thisArg,
                      [value.value, { kind: "number", value: index }],
                      loc,
                  );
        if (mapped.type === "throw") {
            return mapped;
        }
        const written = target.value.writeIndex(index, mapped.value, context, loc);
        if (written.type === "throw") {
            return written;
        }
    }
    return normal({ kind: "object", object: target.value });
}

export function registerTypedArrayFactories(realm: Realm, base: GuestObject): void {
    realm.registerBuiltin(base, "from", 1, (receiver, args, context, loc) =>
        typedArrayFrom(receiver, args, context, loc),
    );
    realm.registerBuiltin(base, "of", 0, (receiver, args, context, loc) => {
        const target = createTypedArrayFromConstructor(
            receiver,
            [{ kind: "number", value: args.length }],
            context,
            loc,
            "write",
        );
        if (target.type === "throw") {
            return target;
        }
        for (let index = 0; index < args.length; index++) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            const written = target.value.writeIndex(index, args[index], context, loc);
            if (written.type === "throw") {
                return written;
            }
        }
        return normal({ kind: "object", object: target.value });
    });
}
