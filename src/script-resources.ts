import type { GeneratorYieldReceiver } from "./generator-yield-receiver.js";
import { putScriptBinding } from "./script-environment.js";
import type { ScriptEnvironment } from "./script-environment.js";
import { initializeScriptBinding } from "./script-environment.js";
import {
    addDisposableResource,
    ResourceDisposal,
    type DisposalKind,
} from "./disposable-resource.js";
import type { OperationContext, Value, ValueCompletion, ThrowCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

export function initializeResourceBinding(
    environment: ScriptEnvironment,
    name: string,
    value: Value,
    context: OperationContext,
    loc: Location,
    disposal: DisposalKind | undefined,
): ValueCompletion {
    if (disposal !== undefined) {
        if (environment.kind === "global" || environment.kind === "object") {
            throw new Error("resource binding requires a local declaration environment");
        }
        const acquired = addDisposableResource(
            environment.resources,
            value,
            context,
            loc,
            disposal,
        );
        if (acquired.type === "throw") {
            return acquired;
        }
    }
    return initializeScriptBinding(environment, name, value, context, loc);
}

export function beginScopeDisposal(
    environment: ScriptEnvironment,
    failure: ThrowCompletion | null,
): ResourceDisposal | null {
    if (
        environment.kind === "global" ||
        environment.kind === "object" ||
        environment.resources.length === 0
    ) {
        return null;
    }
    const resources = environment.resources.splice(0);
    return new ResourceDisposal(resources, failure);
}

export function resumeBindingInitialization(
    receiver: Extract<GeneratorYieldReceiver, { kind: "binding" | "initialization" }>,
    value: Value,
    context: OperationContext,
): ValueCompletion {
    return receiver.kind === "binding"
        ? putScriptBinding(receiver.reference, value, context)
        : initializeResourceBinding(
              receiver.environment,
              receiver.name,
              value,
              context,
              receiver.loc,
              receiver.disposal,
          );
}
