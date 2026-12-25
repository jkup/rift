import { ModuleSourceHost } from "./module-source-host.js";
import type { ByteModuleRead } from "./script-observation-types.js";
import { resolveTest262Module, test262SourcePath } from "./test262-module-path.js";
import { SyntheticModuleRecord } from "../synthetic-module.js";
import type { ExecutableScript } from "../script-record.js";
import type { ModuleRequest } from "../module-syntax.js";
import type { ModuleLoadCompletion } from "../module-loading.js";
import { GuestObject, UNDEFINED, type OperationContext } from "../runtime.js";
import { ModuleSourceObject } from "../module-source.js";
import type { Realm } from "../realm.js";
import type { Location } from "../syntax.js";

export type ByteModuleInput = { bytes: Uint8Array; sha256: string };

// The parent supplies a fresh immutable snapshot directory. No resolution can
// leave its test/ or harness/ tree; no source is read from the external corpus.
export class Test262Modules {
    readonly byteModules: ByteModuleRead[] = [];
    private readonly paths = new Map<string, string>();
    private readonly sourceIds = new Map<ExecutableScript, string>();
    constructor(
        private readonly read: (path: string) => string | null,
        private readonly readSource: (path: string, text: string, loc: Location) => string,
        private readonly registerSource: (record: ExecutableScript, id: string) => void,
        private readonly readBytes: ((path: string) => ByteModuleInput | null) | null,
    ) {}

    registerScript(record: ExecutableScript, path: string): void {
        if (!test262SourcePath(path)) {
            throw new Error("invalid Test262 source path");
        }
        const id = record.inspect().unit.id;
        const previous = this.paths.get(id);
        if (previous !== undefined && previous !== path) {
            throw new Error("Test262 source identity changed");
        }
        this.paths.set(id, path);
        if (record.inspectModule() !== null) {
            record.realm.modules.registerSource(path, record);
        }
    }

    inheritScript(record: ExecutableScript, parent: ExecutableScript): void {
        const path = this.paths.get(parent.importReferrer().inspect().unit.id);
        if (path === undefined) {
            throw new Error("unregistered Test262 module referrer");
        }
        this.registerScript(record, path);
    }

    sourceId(record: ExecutableScript): string | null {
        return this.sourceIds.get(record) ?? null;
    }

    install(realm: Realm): void {
        realm.modules.supportedAttributes.add("type");
        realm.modules.loader = (referrer, request, context, loc) =>
            this.load(referrer, request, context, loc);
    }

    private load(
        referrer: ExecutableScript,
        request: ModuleRequest,
        context: OperationContext,
        loc: Location,
    ): ModuleLoadCompletion {
        // INTERPRETING.md defines this virtual specifier independently of the
        // snapshot filesystem. Repeated imports share one record per Realm.
        if (request.specifier === "<module source>" && request.attributes.length === 0) {
            const realm = context.realm;
            const cached = realm.modules.source(request.specifier);
            if (cached !== null) {
                return { type: "normal", module: cached };
            }
            const intrinsics = realm.modules.sourceIntrinsics();
            const proto = new GuestObject(intrinsics.abstractPrototype);
            const source = new ModuleSourceObject(proto, "ModuleSource");
            const record = new SyntheticModuleRecord(realm, UNDEFINED, source);
            return {
                type: "normal",
                module: realm.modules.registerSource(request.specifier, record),
            };
        }
        let sourceId: string | null = null;
        const host = new ModuleSourceHost(
            context.realm,
            (id: string, wanted: ModuleRequest): string | null => {
                const path = this.paths.get(id);
                return path === undefined ? null : resolveTest262Module(path, wanted.specifier);
            },
            (path: string): string | null => {
                let text: string | null;
                try {
                    text = this.read(path);
                } catch {
                    return null;
                }
                if (text === null) {
                    return null;
                }
                if (text.length <= 100000) {
                    sourceId = this.readSource(path, text, loc);
                }
                return text;
            },
            (path: string): Uint8Array | null => {
                let input: ByteModuleInput | null;
                try {
                    input = this.readBytes === null ? null : this.readBytes(path);
                } catch {
                    input = null;
                }
                // Record failed reads too. Only the parent manifest can distinguish
                // a missing import from a lost or unreadable snapshot file.
                this.byteModules.push({
                    modulePath: path,
                    sha256: input === null ? null : input.sha256,
                });
                return input === null ? null : input.bytes;
            },
        );
        const loaded = host.load(referrer, request, context, loc);
        if (loaded.type === "normal" && sourceId !== null) {
            const record = loaded.module.record;
            if (!(record instanceof SyntheticModuleRecord)) {
                this.registerScript(record, record.inspect().unit.id);
                this.sourceIds.set(record, sourceId);
                this.registerSource(record, sourceId);
            }
        }
        return loaded;
    }
}
