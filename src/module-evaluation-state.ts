import type { ModuleLinkRecord } from "./module-link-record.js";
import type { PromiseCapability } from "./promise.js";
import type { ThrowCompletion } from "./runtime.js";

import type { ScriptSourceSnapshot, ScriptJobFailure } from "./script-execution-types.js";

export class ModuleEvaluationState {
    status: "unevaluated" | "evaluating" | "evaluating-async" | "evaluated" = "unevaluated";
    ancestor = 0;
    cycleRoot: ModuleLinkRecord | null = null;
    asyncOrder: number | null | "done" = null;
    pendingDependencies = 0;
    readonly parents: ModuleLinkRecord[] = [];
    error: ThrowCompletion | null = null;
    errorSource: ScriptSourceSnapshot | null = null;
    bodyFailure: ScriptJobFailure | null = null;
    capability: PromiseCapability | null = null;
}
