// Algorithm: https://tc39.es/proposal-joint-iteration/
import type { Location } from "../syntax.js";
import {
    GuestObject,
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type PropertyKey,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import { iteratorStep, iteratorStepValue, type IteratorRecord } from "../iterator.js";
import { iteratorResult } from "../iterator-result.js";
import { arrayFromList } from "../array-create.js";
import { IteratorHelper, closeIterators } from "./iterator-helper.js";

export type ZipMode = "shortest" | "longest" | "strict";
export class ZipHelper extends IteratorHelper {
    constructor(
        proto: GuestObject,
        resume: GuestObject,
        readonly iters: IteratorRecord[],
        readonly mode: ZipMode,
        readonly padding: Value[],
        readonly keys: PropertyKey[] | null,
    ) {
        super(proto, resume, iters.slice());
    }
}
function removeOpen(helper: ZipHelper, iter: IteratorRecord): void {
    const index = helper.underlying.indexOf(iter);
    if (index >= 0) {
        helper.underlying.splice(index, 1);
    }
}
function complete(
    helper: ZipHelper,
    result: ValueCompletion,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const closed = closeIterators(helper.underlying, result, context, loc);
    helper.state = "done";
    return closed.type === "throw" ? closed : iteratorResult(UNDEFINED, true, context, loc);
}
function strictEnd(
    helper: ZipHelper,
    index: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (index === 0) {
        for (let k = 1; k < helper.iters.length; k++) {
            const iter = helper.iters[k];
            const step = iteratorStep(iter, context, loc);
            if (step.type === "throw") {
                removeOpen(helper, iter);
                return complete(helper, step, context, loc);
            }
            if (step.value !== null) {
                break;
            }
            removeOpen(helper, iter);
        }
        if (helper.underlying.length === 0) {
            return complete(helper, normal(), context, loc);
        }
    }
    return complete(
        helper,
        languageFailure(context.realm, "TypeError", "zip inputs have different lengths", loc),
        context,
        loc,
    );
}
function finishRow(
    helper: ZipHelper,
    values: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const keys = helper.keys;
    let result: ValueCompletion;
    if (keys === null) {
        result = arrayFromList(values, context, loc);
    } else {
        const object = new GuestObject(null);
        for (let i = 0; i < keys.length; i++) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            object.bootstrapDefine(keys[i], {
                value: values[i],
                writable: true,
                enumerable: true,
                configurable: true,
            });
        }
        result = normal({ kind: "object", object });
    }
    if (result.type === "throw") {
        return result;
    }
    helper.state = "yield";
    return iteratorResult(result.value, false, context, loc);
}
export function advanceZip(
    helper: ZipHelper,
    returning: boolean,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (returning || helper.iters.length === 0) {
        return complete(helper, normal(), context, loc);
    }
    const values: Value[] = [];
    for (let i = 0; i < helper.iters.length; i++) {
        const iter = helper.iters[i];
        if (iter.done) {
            values.push(helper.padding[i]);
            continue;
        }
        const step = iteratorStepValue(iter, context, loc);
        if (step.type === "throw") {
            removeOpen(helper, iter);
            return complete(helper, step, context, loc);
        }
        if (!step.done) {
            values.push(step.value);
            continue;
        }
        removeOpen(helper, iter);
        if (helper.mode === "shortest") {
            return complete(helper, normal(), context, loc);
        }
        if (helper.mode === "strict") {
            return strictEnd(helper, i, context, loc);
        }
        if (helper.underlying.length === 0) {
            return complete(helper, normal(), context, loc);
        }
        values.push(helper.padding[i]);
    }
    return finishRow(helper, values, context, loc);
}
