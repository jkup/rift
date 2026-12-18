import type { Realm } from "../../src/realm.js";
import { prepareBoundedScript } from "../../src/script-record.js";
import {
    createScriptSession,
    evaluateScript,
    type ScriptSession,
} from "../../src/script-execution.js";
import type { ValueCompletion } from "../../src/runtime.js";
import { check } from "./check.js";

// This group of drivers shares a historical source ID. Keep it stable for
// location and cross-Realm tests that inspect the original Script record.
export function run(
    source: string,
    realm: Realm,
    session: ScriptSession = createScriptSession(),
): ValueCompletion {
    const prepared = prepareBoundedScript({ id: "generator-start", text: source }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare " + prepared.kind + ": " + source);
    }
    const result = evaluateScript(session, prepared.record).completion;
    const state = session.inspect();
    check(state.active === null && state.calls === 0 && state.depth === 0, "caller state restored");
    return result;
}
