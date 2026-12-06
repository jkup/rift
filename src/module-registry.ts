import type { SyntheticModuleRecord } from "./synthetic-module.js";
import { ModuleLinkRecord } from "./module-link-record.js";
import type { ExecutableScript } from "./script-record.js";
import type { Realm } from "./realm.js";
import type { ModuleLoader } from "./module-loading.js";

export class ModuleRegistry {
    loader: ModuleLoader | null = null;
    readonly supportedAttributes: Set<string> = new Set();
    private readonly sources: Map<string, ModuleLinkRecord> = new Map();
    private readonly records: Map<ExecutableScript | SyntheticModuleRecord, ModuleLinkRecord> =
        new Map();
    private order = 0;
    constructor(private readonly realm: Realm) {}

    source(id: string): ModuleLinkRecord | null {
        return this.sources.get(id) ?? null;
    }

    registerSource(id: string, record: ExecutableScript | SyntheticModuleRecord): ModuleLinkRecord {
        const module = this.record(record);
        const existing = this.sources.get(id);
        if (existing !== undefined && existing !== module) {
            throw new Error("module source already registered");
        }
        this.sources.set(id, module);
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
