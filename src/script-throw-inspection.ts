// Fixed observed entry only. Guest Gets remain inside the session's active run.
export { evaluateScriptObserved } from "./script-execution-internal.js";
export type {
    ObservedScriptEvaluation,
    ScriptThrowInspection,
} from "./script-execution-internal.js";

import { ScriptSession } from "./script-session.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import type { ObservedScriptEvaluation } from "./script-execution-types.js";

export function evaluateModuleObserved(
    session: ScriptSession,
    module: ModuleLinkRecord,
): ObservedScriptEvaluation {
    return ScriptSession.evaluateModuleObserved(session, module, false)!;
}

// This checkpoint reports the settled graph without executing its body again.
// A pending TLA promise remains pending even when the job queue is empty.
export function inspectModuleEvaluation(
    session: ScriptSession,
    module: ModuleLinkRecord,
): ObservedScriptEvaluation | null {
    return ScriptSession.evaluateModuleObserved(session, module, true);
}
