import type { Realm } from "./realm.js";
import type { ExecutableScript, ScriptGuestCallable } from "./script-execution-internal.js";
import type { ThrowCompletion, ValueCompletion, Value, OperationContext } from "./runtime.js";
import type { ScriptEnvironment } from "./script-environment.js";
import type { PrivateEnvironment } from "./private-names.js";
import type { Location } from "./syntax.js";

export type ScriptJobFailure = {
    readonly completion: ThrowCompletion;
    readonly source: ScriptSourceSnapshot;
};
export type ScriptJobDrain = {
    readonly completed: number;
    readonly failures: ScriptJobFailure[];
    readonly fatal: boolean;
};
export type QueuedScriptJob = {
    readonly realm: Realm;
    readonly run: (context: OperationContext) => ValueCompletion;
    readonly source: ScriptSourceSnapshot;
};
export type ScriptLimits = { readonly maxSteps: number; readonly maxCalls: number };
export type ScriptEvaluation =
    | { phase: "body"; completion: ValueCompletion }
    | { phase: "instantiation"; completion: ThrowCompletion };
export type ScriptSourceSnapshot = {
    readonly realm: Realm;
    readonly record: ExecutableScript;
    readonly unitId: string;
    readonly loc: Location;
};
export type ScriptThrowInspection =
    | { readonly kind: "available"; readonly name: string; readonly realm: Realm }
    | { readonly kind: "absent" | "non-callable" | "foreign-profile" }
    | { readonly kind: "non-string-name"; readonly realm: Realm }
    | {
          readonly kind: "abrupt" | "resource-limit" | "unsupported-operation";
          readonly completion: ThrowCompletion;
          readonly source: ScriptSourceSnapshot;
      };
export type ObservedScriptEvaluation = {
    readonly evaluation: ScriptEvaluation;
    readonly source: ScriptSourceSnapshot | null;
    readonly inspection: ScriptThrowInspection | null;
};
export type ScriptFrameSnapshot = {
    readonly realm: Realm;
    readonly record: ExecutableScript;
    readonly scopeId: number;
    readonly lexical: ScriptEnvironment;
    readonly variable: ScriptEnvironment;
    readonly strict: boolean;
    readonly thisValue: Value;
    readonly function: ScriptGuestCallable | null;
    readonly privateEnvironment: PrivateEnvironment | null;
    readonly phase: "instantiation" | "body";
};
export type ScriptSessionSnapshot = {
    steps: number;
    calls: number;
    depth: number;
    active: ScriptFrameSnapshot | null;
    lastAbrupt: ScriptSourceSnapshot | null;
};

import type { Builtin, ConstructBuiltin, GuestObject } from "./runtime.js";
export type BuiltinPermit =
    | {
          kind: "call";
          context: OperationContext;
          realm: Realm;
          invoke: Builtin;
          receiver: Value;
          args: Value[];
          loc: Location;
          used: boolean;
          source: ScriptSourceSnapshot;
      }
    | {
          kind: "construct";
          context: OperationContext;
          realm: Realm;
          invoke: ConstructBuiltin;
          callee: GuestObject;
          newTarget: GuestObject;
          args: Value[];
          loc: Location;
          used: boolean;
          source: ScriptSourceSnapshot;
      };
