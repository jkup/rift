import { ModuleEnvironment } from "./module-environment.js";
import {
    ScriptDeclarativeEnvironment,
    ScriptFunctionEnvironment,
    ScriptClassInitializationEnvironment,
    ScriptObjectEnvironment,
    type ScriptEnvironment,
} from "./script-environment.js";
import type { Realm } from "./realm.js";

export function validateScriptEnvironment(environment: ScriptEnvironment, realm: Realm): void {
    const seen = new Map<ScriptEnvironment, boolean>();
    let current = environment;
    while (true) {
        if (current === null || typeof current !== "object" || seen.has(current)) {
            throw new Error("invalid Script environment chain");
        }
        seen.set(current, true);
        if (current.kind === "global") {
            if (current.record !== realm.globalEnvironment) {
                throw new Error("foreign Script environment terminal");
            }
            return;
        }
        // Keep this check before tag narrowing for ScriptC's instanceof lowering.
        const objectEnvironment = current instanceof ScriptObjectEnvironment;
        if (
            (current.kind !== "declarative" ||
                !(current instanceof ScriptDeclarativeEnvironment)) &&
            (current.kind !== "function" || !(current instanceof ScriptFunctionEnvironment)) &&
            (current.kind !== "class-initializer" ||
                !(current instanceof ScriptClassInitializationEnvironment)) &&
            (current.kind !== "object" || !objectEnvironment) &&
            (current.kind !== "module" || !(current instanceof ModuleEnvironment))
        ) {
            throw new Error("invalid Script environment tag");
        }
        current = current.outer;
    }
}
