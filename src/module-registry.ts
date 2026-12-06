import { ModuleLinkRecord } from "./module-link-record.js";
import type { ExecutableScript } from "./script-record.js";
import type { Realm } from "./realm.js";

export class ModuleRegistry {
    private readonly records: Map<ExecutableScript, ModuleLinkRecord> = new Map();
    private order = 0;
    constructor(private readonly realm: Realm) {}

    record(record: ExecutableScript): ModuleLinkRecord {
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
