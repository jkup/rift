// Algorithm: https://tc39.es/proposal-iterator-sequencing/
import type { Realm } from "../realm.js";
import type { Location } from "../syntax.js";
import {
    GuestObject,
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import {
    getIteratorFromMethod,
    iteratorStepValue,
    iteratorCloseNormally,
    type IteratorRecord,
} from "../iterator.js";
import { iteratorResult } from "../iterator-result.js";
import { wellKnownIterator } from "../symbols.js";
import { IteratorHelper } from "./iterator-helper.js";

type Iterable = { input: Value; method: Value };
class ConcatHelper extends IteratorHelper {
    index = 0;
    active: IteratorRecord | null = null;
    constructor(
        proto: GuestObject,
        resume: GuestObject,
        readonly iterables: Iterable[],
    ) {
        super(proto, resume, []);
    }
}
function advance(
    helper: ConcatHelper,
    returning: boolean,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (returning) {
        const closed =
            helper.active === null ? normal() : iteratorCloseNormally(helper.active, context, loc);
        helper.state = "done";
        return closed.type === "throw" ? closed : iteratorResult(UNDEFINED, true, context, loc);
    }
    while (helper.index < helper.iterables.length) {
        if (helper.active === null) {
            const input = helper.iterables[helper.index];
            const acquired = getIteratorFromMethod(input.input, input.method, context, loc);
            if (acquired.type === "throw") {
                return acquired;
            }
            helper.active = acquired.value;
        }
        const step = iteratorStepValue(helper.active, context, loc);
        if (step.type === "throw") {
            return step;
        }
        if (!step.done) {
            helper.state = "yield";
            return iteratorResult(step.value, false, context, loc);
        }
        helper.active = null;
        helper.index++;
    }
    helper.state = "done";
    return iteratorResult(UNDEFINED, true, context, loc);
}
export function registerIteratorConcat(
    realm: Realm,
    constructor: GuestObject,
    proto: GuestObject,
): void {
    const resume = realm.createBuiltin("", 0, (receiver, args, context, loc): ValueCompletion => {
        if (receiver.kind !== "object" || !(receiver.object instanceof ConcatHelper)) {
            throw new Error("concat helper invariant");
        }
        return advance(receiver.object, args[0].kind === "boolean" && args[0].value, context, loc);
    });
    realm.registerBuiltin(
        constructor,
        "concat",
        0,
        (_receiver, args, context, loc): ValueCompletion => {
            const iterables: Iterable[] = [];
            for (const input of args) {
                const step = context.tick(loc);
                if (step.type === "throw") {
                    return step;
                }
                if (input.kind !== "object") {
                    return languageFailure(
                        context.realm,
                        "TypeError",
                        "concat requires iterable objects",
                        loc,
                    );
                }
                const method = input.object.internalGet(wellKnownIterator, input, context, loc);
                if (method.type === "throw") {
                    return method;
                }
                if (method.value.kind !== "object" || method.value.object.callable === null) {
                    return languageFailure(
                        context.realm,
                        "TypeError",
                        "concat input is not iterable",
                        loc,
                    );
                }
                iterables.push({ input, method: method.value });
            }
            return normal({ kind: "object", object: new ConcatHelper(proto, resume, iterables) });
        },
    );
}
