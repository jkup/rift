// Algorithm: https://tc39.es/ecma262/#sec-math.sumprecise
import type { Realm } from "../realm.js";
import { ExactSum } from "../exact-sum.js";
import { getIterator, iteratorStepValue, iteratorCloseOnThrow } from "../iterator.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type GuestObject,
    type ValueCompletion,
} from "../runtime.js";
export function registerPreciseSum(realm: Realm, object: GuestObject): void {
    realm.registerBuiltin(
        object,
        "sumPrecise",
        1,
        (_receiver, args, context, loc): ValueCompletion => {
            const acquired = getIterator(args.length === 0 ? UNDEFINED : args[0], context, loc);
            if (acquired.type === "throw") {
                return acquired;
            }
            const accumulator = new ExactSum();
            let count = 0;
            while (true) {
                const next = iteratorStepValue(acquired.value, context, loc);
                if (next.type === "throw") {
                    return next;
                }
                if (next.done) {
                    return normal({ kind: "number", value: accumulator.result() });
                }
                if (count >= 9007199254740991) {
                    return iteratorCloseOnThrow(
                        acquired.value,
                        languageFailure(
                            context.realm,
                            "RangeError",
                            "sumPrecise input exceeds safe length",
                            loc,
                        ),
                        context,
                        loc,
                    );
                }
                if (next.value.kind !== "number") {
                    return iteratorCloseOnThrow(
                        acquired.value,
                        languageFailure(
                            context.realm,
                            "TypeError",
                            "sumPrecise requires Number values",
                            loc,
                        ),
                        context,
                        loc,
                    );
                }
                accumulator.add(next.value.value);
                count++;
            }
        },
    );
}
