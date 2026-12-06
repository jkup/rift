import type { ModuleLinkRecord } from "./module-link-record.js";

export type ScriptEntry =
    | { kind: "script" }
    | { kind: "module-body"; module: ModuleLinkRecord | null }
    | { kind: "module-graph" | "module-result"; module: ModuleLinkRecord };
