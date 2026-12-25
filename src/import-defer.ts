import { arrayFromList } from "./array-create.js";
import { gatherAsyncDependencies } from "./module-defer.js";
import { evaluateLinkedModuleGraph } from "./module-evaluation.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import { GuestPromise, intrinsicPromiseCapability, type PromiseCapability } from "./promise.js";
import type { Realm } from "./realm.js";
import {
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

type EvaluationResults = {
    values: Value[];
    remaining: number;
    capability: PromiseCapability;
};

function resolveElement(index: number, results: EvaluationResults, realm: Realm): Value {
    const callback = realm.createBuiltin(
        "",
        1,
        (_receiver, args, context, loc): ValueCompletion => {
            // Only internal promise reactions can invoke this handler, once per input.
            results.values[index] = args[0];
            results.remaining--;
            if (results.remaining !== 0) {
                return normal();
            }
            // Resolving with the actual array matters if Array.prototype has a "then".
            const array = arrayFromList(results.values, context, loc);
            if (array.type === "throw") {
                return array;
            }
            return context.call(results.capability.resolve, UNDEFINED, [array.value], loc);
        },
    );
    return { kind: "object", object: callback };
}

// SafePerformPromiseAll for a nonempty list of module evaluation promises.
// Neither guest Promise.all nor a potentially replaced Promise.prototype.then
// participates in installing these internal reactions.
function waitForEvaluations(
    promises: GuestPromise[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const results: EvaluationResults = {
        values: [],
        remaining: promises.length,
        capability: intrinsicPromiseCapability(context.realm),
    };
    for (const promise of promises) {
        const fulfilled = resolveElement(results.values.length, results, context.realm);
        results.values.push(UNDEFINED);
        const reaction = promise.then(null, fulfilled, results.capability.reject, context, loc);
        if (reaction.type === "throw") {
            return reaction;
        }
    }
    return normal(results.capability.promise);
}

// ContinueDynamicImport starts all async evaluations before observing any of
// their promises. An empty list needs no promise or extra reaction job.
export function evaluateAsyncDependencies(
    module: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const dependencies = gatherAsyncDependencies(module, context, loc);
    if (dependencies.type === "throw") {
        return dependencies;
    }
    if (dependencies.modules.length === 0) {
        return normal();
    }
    const promises: GuestPromise[] = [];
    for (const dependency of dependencies.modules) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const evaluated = evaluateLinkedModuleGraph(dependency, context, loc);
        if (evaluated.type === "throw") {
            return evaluated;
        }
        if (
            evaluated.value.kind !== "object" ||
            !(evaluated.value.object instanceof GuestPromise)
        ) {
            throw new Error("module evaluation did not return a promise");
        }
        promises.push(evaluated.value.object);
    }
    return waitForEvaluations(promises, context, loc);
}
