import type { ScriptDeclarativeEnvironment } from "./script-environment.js";
import type { Declaration } from "./script-declaration-types.js";
import type {
    InternalBooleanCompletion,
    ValueCompletion,
    Value,
    OperationContext,
} from "./runtime.js";

// Annex B shares the block binding between repeated ordinary function
// declarations. Each declaration still creates its own function object in order.
export function createBlockBinding(
    environment: ScriptDeclarativeEnvironment,
    declaration: Declaration,
): InternalBooleanCompletion {
    const { name, loc } = declaration.site;
    const existing = environment.hasBinding(name, loc);
    if (existing.type === "throw" || existing.value) {
        return existing;
    }
    const created =
        declaration.kind === "const"
            ? environment.createImmutableBinding(name, loc)
            : environment.createMutableBinding(name, loc);
    return created.type === "throw" ? created : { type: "normal", value: false };
}

export function initializeBlockFunction(
    environment: ScriptDeclarativeEnvironment,
    declaration: Declaration,
    value: Value,
    context: OperationContext,
    repeated: boolean,
): ValueCompletion {
    const { name, loc } = declaration.site;
    return repeated
        ? environment.setMutableBinding(name, value, context, loc)
        : environment.initializeBinding(name, value, context, loc);
}
