import type { ModuleLinkRecord } from "./module-link-record.js";
import type { ExecutableScript } from "./script-record.js";
import type { ScriptFrameSnapshot, ScriptSourceSnapshot } from "./script-execution-types.js";
import type { ScriptFunctionEnvironment } from "./script-environment.js";
import type { Stmt } from "./syntax.js";
import type { ThrowCompletion } from "./runtime.js";
import type {
    Value,
    ValueCompletion,
    GuestObject,
    PrivateElement,
    PropertyKey,
    ScriptJob,
} from "./runtime.js";
import type {
    Location,
    Expr,
    DestructuringPattern,
    ClassFieldInitializer,
    ClassStaticBlock,
} from "./syntax.js";
import type { ScriptEnvironment } from "./script-environment.js";
import type { PrivateName } from "./private-names.js";
import type { Realm } from "./realm.js";
export type FunctionExecution = {
    callee: GuestObject;
    enter: (environment: ScriptEnvironment) => void;
    evaluate: (initializer: Expr, name: string | null) => ValueCompletion;
    initializePattern: (
        pattern: DestructuringPattern,
        value: Value,
        environment: ScriptEnvironment,
    ) => ValueCompletion;
};
export type ClassFieldRecord = {
    kind: "field";
    key: PropertyKey | PrivateName;
    loc: Location;
    initializer: ClassFieldInitializer | null;
    homeObject: GuestObject;
};
export type ClassInitializerRecord =
    | ClassFieldRecord
    | {
          kind: "static-block";
          loc: Location;
          initializer: ClassStaticBlock;
          homeObject: GuestObject;
      };
export type PrivateMethodRecord = { element: PrivateElement; loc: Location };
export type ActiveOperationContext = {
    enterObjectOperation?: (loc: Location) => ValueCompletion;
    leaveObjectOperation?: () => void;
    realm: Realm;
    call: (callee: Value, receiver: Value, args: Value[], loc: Location) => ValueCompletion;
    tick: (loc: Location) => ValueCompletion;
    enqueueJob?: (job: ScriptJob, loc: Location) => ValueCompletion;
    evaluateShadowRealm?: (realm: Realm, text: string, loc: Location) => ValueCompletion;
    inShadowRealm?: (
        realm: Realm,
        operation: (caller: ExecutableScript) => ValueCompletion,
    ) => ValueCompletion;
    executeModule?: (record: ExecutableScript, module: ModuleLinkRecord) => ValueCompletion;
    restoreModuleError?: (error: ThrowCompletion, source: ScriptSourceSnapshot | null) => void;
    construct?: (callee: Value, args: Value[], newTarget: Value, loc: Location) => ValueCompletion;
};

export type PreparedFunctionBody = {
    frame: ScriptFrameSnapshot;
    body: Stmt[];
    environment: ScriptFunctionEnvironment;
};
export type FunctionPreparation =
    | { type: "normal"; activation: PreparedFunctionBody }
    | ThrowCompletion;
