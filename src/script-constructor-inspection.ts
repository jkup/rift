import type { OperationContext, ThrowCompletion } from "./runtime.js";
import type { ScriptThrowInspection } from "./script-execution-types.js";

export function inspectThrownConstructor(
    completion: ThrowCompletion,
    context: OperationContext,
    abrupt: (completion: ThrowCompletion) => ScriptThrowInspection,
): ScriptThrowInspection {
    const value = completion.value;
    if (value.kind !== "object") {
        return { kind: "absent" };
    }
    const loc = completion.diagnostic.loc;
    const constructor = value.object.internalGet("constructor", value, context, loc);
    if (constructor.type === "throw") {
        return abrupt(constructor);
    }
    const callee = constructor.value;
    if (callee.kind === "null" || callee.kind === "undefined") {
        return { kind: "absent" };
    }
    if (callee.kind !== "object" || callee.object.callable === null) {
        return { kind: "non-callable" };
    }
    const realm = callee.object.callable.realm;
    if (realm.profile !== "script") {
        return { kind: "foreign-profile" };
    }
    const name = callee.object.internalGet("name", callee, context, loc);
    if (name.type === "throw") {
        return abrupt(name);
    }
    return name.value.kind === "string"
        ? { kind: "available", name: name.value.value, realm }
        : { kind: "non-string-name", realm };
}
