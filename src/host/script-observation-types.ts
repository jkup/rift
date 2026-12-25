import type { Guard, RuntimeCapability, SyntaxCapability } from "../outcomes.js";

export type ObservationUnit = { id: string; role: "harness" | "test"; text: string; path?: string };
export type ScriptObservationRequest = {
    nonce: string;
    requestSha256: string;
    action: "parse-only" | "execute" | "execute-async";
    preflightId: string | null;
    steps: number;
    calls: number;
    units: ObservationUnit[];
    moduleInputs?: { directory: string; goal: "script" | "module" };
};
export type ScriptControlReport = {
    version: 1;
    nonce: string;
    control: string;
    input: string;
    passed: boolean;
    observed: number[];
    effects: string;
};

// Data only. Sites identify parent-registered source occurrences and Realms;
// they never carry guest objects, ASTs, or authority to execute a Script.
export type ScriptSite = {
    unitId: string;
    realmId: string;
    location: { line: number; column: number };
};
export type ScriptOperation = {
    stage: "harness" | "test";
    phase: "parse" | "instantiation" | "body";
    unitId: string;
    realmId: string;
};
export type ScriptOriginalThrow = {
    valueKind:
        | "undefined"
        | "null"
        | "boolean"
        | "number"
        | "bigint"
        | "string"
        | "symbol"
        | "object";
    origin: "guest" | "engine-diagnostic";
    site: ScriptSite;
};
export type ScriptConstructor =
    | { outcome: "available"; name: string; realmId: string; secondary: null }
    | {
          outcome: "absent" | "non-callable" | "foreign-profile" | "unregistered-realm";
          name: null;
          realmId: null;
          secondary: null;
      }
    | { outcome: "non-string-name"; name: null; realmId: string; secondary: null }
    | { outcome: "abrupt"; name: null; realmId: null; secondary: ScriptOriginalThrow };
export type ScriptResult =
    | { kind: "normal" }
    | {
          kind: "async-failure";
          reasonCode:
              | "missing-completion"
              | "duplicate-completion"
              | "reported-failure"
              | "job-throw"
              | "pending-module";
          diagnostic?: string;
      }
    | {
          kind: "throw";
          phase: "runtime";
          original: ScriptOriginalThrow;
          constructor: ScriptConstructor;
          diagnostic?: string;
      }
    | {
          kind: "syntax-error";
          phase: "parse";
          constructorName: "SyntaxError";
          ruleCode:
              | "declaration-statement"
              | "expression-syntax"
              | "pattern-syntax"
              | "token-syntax"
              | "grammar-syntax"
              | "control-flow"
              | "formal-parameters"
              | "class-definition"
              | "strict-legacy-escape"
              | "strict-legacy-number"
              | "declaration-conflict"
              | "restricted-identifier"
              | "strict-reserved-identifier"
              | "async-function-statement"
              | "return-outside-function"
              | "duplicate-block-lexical-function"
              | "duplicate-strict-parameter"
              | "assignment-target"
              | "lexical-declaration-statement"
              | "numeric-separator"
              | "regexp-literal"
              | "private-name";
          diagnostic?: string;
      }
    | {
          kind: "unsupported-syntax";
          capabilityCode: SyntaxCapability | "script.uncertified-conflict";
          diagnostic?: string;
      }
    | {
          kind: "unsupported-operation";
          phase: "runtime";
          capabilityCode: RuntimeCapability;
          diagnostic?: string;
      }
    | { kind: "unsupported-profile"; reasonCode: "strict" | "realm"; diagnostic?: string }
    | {
          kind: "resource-limit";
          guardCode: Guard;
          count: number;
          limit: number;
          diagnostic?: string;
      };
export type ByteModuleRead = { modulePath: string; sha256: string | null };
export type ChildV2 = {
    host?: {
        realms: { id: string; parent: ScriptSite }[];
        sources: { id: string; text: string; parent: ScriptSite; modulePath?: string }[];
        byteModules?: ByteModuleRead[];
    };
    driverVersion: 2;
    nonce: string;
    requestSha256: string;
    mode: "script-observation" | "conformance";
    operation: ScriptOperation;
    source: ScriptSite | null;
    testBodyEvaluated: boolean;
    harnessValidated: boolean;
    preflightId: string | null;
    completedUnits: string[];
    inspection: { original: ScriptOriginalThrow; operation: ScriptOperation } | null;
    result: ScriptResult;
};
