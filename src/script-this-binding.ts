import { scriptThisEnvironment, type ScriptEnvironment } from "./script-environment.js";
import { FunctionActivation } from "./script-function-activation.js";
import { normal, type OperationContext, type ValueCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

export function scriptThisBinding(
    environment: ScriptEnvironment,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const binding = scriptThisEnvironment(environment);
    if (binding instanceof FunctionActivation) {
        return binding.getThisBinding(context.realm, loc);
    }
    return normal(binding === null ? context.realm.globalThisValue : binding.thisValue);
}
