import { ModuleSourceIntrinsics } from "./module-source.js";
import type { SyntheticModuleRecord } from "./synthetic-module.js";
import { ModuleLinkRecord } from "./module-link-record.js";
import type { ExecutableScript } from "./script-record.js";
import type { Realm } from "./realm.js";
import type { ModuleLoader } from "./module-loading.js";

export class ModuleRegistry {
    loader: ModuleLoader | null = null;
    readonly supportedAttributes: Set<string> = new Set();
    private readonly sources: Map<string, Map<string, ModuleLinkRecord>> = new Map();
    private readonly records: Map<ExecutableScript | SyntheticModuleRecord, ModuleLinkRecord> =
        new Map();
    private intrinsics: ModuleSourceIntrinsics | null = null;
    private order = 0;
    constructor(private readonly realm: Realm) {}

    sourceIntrinsics(): ModuleSourceIntrinsics {
        if (this.intrinsics === null) {
            this.intrinsics = new ModuleSourceIntrinsics(this.realm);
        }
        return this.intrinsics;
    }

    source(id: string, format = "javascript"): ModuleLinkRecord | null {
        return this.sources.get(format)?.get(id) ?? null;
    }

    registerSource(
        id: string,
        record: ExecutableScript | SyntheticModuleRecord,
        format = "javascript",
    ): ModuleLinkRecord {
        const module = this.record(record);
        // The same canonical file can be imported as executable code or data.
        // Keep format separate from its identity, without encoding it into a path.
        let sources = this.sources.get(format);
        if (sources === undefined) {
            sources = new Map();
            this.sources.set(format, sources);
        }
        const existing = sources.get(id);
        if (existing !== undefined && existing !== module) {
            throw new Error("module source already registered");
        }
        sources.set(id, module);
        return module;
    }

    record(record: ExecutableScript | SyntheticModuleRecord): ModuleLinkRecord {
        if (record.realm !== this.realm) {
            throw new Error("foreign module record");
        }
        const existing = this.records.get(record);
        if (existing !== undefined) {
            return existing;
        }
        const module = new ModuleLinkRecord(record);
        this.records.set(record, module);
        return module;
    }

    nextAsyncOrder(): number {
        return this.order++;
    }
}
