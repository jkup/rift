import type { ModuleLinkRecord } from "./module-link-record.js";
import type { Realm } from "./realm.js";
import type { Location } from "./syntax.js";
import type { Value, ValueCompletion } from "./runtime.js";
import type { ExecutableScript } from "./script-record.js";

export type ScriptJob = {
    readonly realm: Realm | null;
    readonly run: (context: OperationContext) => ValueCompletion;
};
export type OperationContext = {
    enterObjectOperation?: (loc: Location) => ValueCompletion;
    leaveObjectOperation?: () => void;
    readonly realm: Realm;
    call: (callee: Value, receiver: Value, args: Value[], loc: Location) => ValueCompletion;
    tick: (loc: Location) => ValueCompletion;
    enqueueJob?: (job: ScriptJob, loc: Location) => ValueCompletion;
    executeModule?: (record: ExecutableScript, module: ModuleLinkRecord) => ValueCompletion;
    construct?: (callee: Value, args: Value[], newTarget: Value, loc: Location) => ValueCompletion;
};
