import { installTest262Print } from "./test262-print.js";
import { Test262Modules, type ByteModuleInput } from "./test262-modules.js";
import { Realm } from "../realm.js";
import { GuestArrayBuffer } from "../binary-buffer.js";
import { prepareBoundedScript, type ExecutableScript } from "../script-record.js";
import {
    evaluateHostScript,
    type ScriptSession,
    type ScriptSourceSnapshot,
} from "../script-execution.js";
import {
    languageFailure,
    normal,
    resourceFailure,
    unsupportedFailure,
    UNDEFINED,
    type GuestObject,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";
import { scriptSourceSite } from "./script-source-site.js";
import type { ChildV2, ScriptSite } from "./script-observation-types.js";

export type HostRealm = { realm: Realm; id: string; parent: ScriptSourceSnapshot };
type HostSourceRegistration = {
    id: string;
    text: string;
    parent: ScriptSourceSnapshot;
    modulePath?: string;
};
export type HostSource = HostSourceRegistration & { record: ExecutableScript };

// Test262's host contract lives in its pinned INTERPRETING.md. These services
// execute only Rift records, sharing the caller's session, job queue and limits.
export class Test262Host {
    readonly realms: HostRealm[] = [];
    readonly sources: HostSourceRegistration[] = [];
    private readonly modules: Test262Modules | null;
    constructor(
        private session: ScriptSession,
        private records: Map<ExecutableScript, string>,
        private realmIds: Map<Realm, string>,
        private output: (text: string) => void,
        moduleRead: ((path: string) => string | null) | null = null,
        moduleReadBytes: ((path: string) => ByteModuleInput | null) | null = null,
        private initialize: ((realm: Realm) => void) | null = null,
    ) {
        this.modules =
            moduleRead === null
                ? null
                : new Test262Modules(
                      moduleRead,
                      (path: string, text: string, loc: Location): string => {
                          const id = "module-source" + this.sources.length;
                          this.sources.push({
                              id,
                              text,
                              parent: this.parent(loc),
                              modulePath: path,
                          });
                          return id;
                      },
                      (record: ExecutableScript, id: string): void => {
                          this.records.set(record, id);
                      },
                      moduleReadBytes,
                  );
    }

    registerScript(record: ExecutableScript, path: string): void {
        this.modules?.registerScript(record, path);
    }

    registrations(): NonNullable<ChildV2["host"]> {
        const registrations: NonNullable<ChildV2["host"]> = {
            realms: this.realms.map((entry, _index, _array) => ({
                id: entry.id,
                parent: this.site(entry.parent),
            })),
            sources: this.sources.map((entry, _index, _array) => {
                const source: {
                    id: string;
                    text: string;
                    parent: ScriptSite;
                    modulePath?: string;
                } = {
                    id: entry.id,
                    text: entry.text,
                    parent: this.site(entry.parent),
                };
                if (entry.modulePath !== undefined) {
                    source.modulePath = entry.modulePath;
                }
                return source;
            }),
        };
        if (this.modules !== null && this.modules.byteModules.length > 0) {
            registrations.byteModules = this.modules.byteModules.slice();
        }
        return registrations;
    }

    site(snapshot: ScriptSourceSnapshot): ScriptSite {
        const dynamic = snapshot.record.inspectDynamicSource();
        if (dynamic === null) {
            const moduleId = this.modules?.sourceId(snapshot.record) ?? null;
            if (moduleId !== null) {
                if (snapshot.unitId !== snapshot.record.inspect().unit.id) {
                    throw new Error("invalid module source snapshot");
                }
                return scriptSourceSite(
                    { ...snapshot, unitId: moduleId },
                    this.records,
                    this.realmIds,
                );
            }
            return scriptSourceSite(snapshot, this.records, this.realmIds);
        }
        if (dynamic.unitId !== snapshot.unitId) {
            throw new Error("invalid dynamic source snapshot");
        }
        // A long sequence of eval-created closures can have deep ancestry even
        // without deep guest recursion. Walk it iteratively on the host stack.
        const pending: HostSource[] = [];
        let current = snapshot;
        while (!this.records.has(current.record)) {
            const origin = current.record.inspectDynamicSource();
            if (origin === null || origin.unitId !== current.unitId) {
                throw new Error("unregistered dynamic source ancestor");
            }
            pending.push({
                record: current.record,
                id: "",
                text: origin.text,
                parent: origin.parent,
            });
            current = origin.parent;
        }
        for (let index = pending.length - 1; index >= 0; index--) {
            const entry = pending[index];
            entry.id = "dynamic-source" + this.sources.length;
            this.records.set(entry.record, entry.id);
            this.sources.push(entry);
        }
        const id = this.records.get(snapshot.record);
        if (id === undefined) {
            throw new Error("missing dynamic source registration");
        }
        return scriptSourceSite({ ...snapshot, unitId: id }, this.records, this.realmIds);
    }

    private parent(loc: Location): ScriptSourceSnapshot {
        const active = this.session.inspect().active;
        if (active === null) {
            throw new Error("Test262 service requires an active Script");
        }
        const dynamic = active.record.inspectDynamicSource();
        const unitId = dynamic === null ? active.record.inspect().unit.id : dynamic.unitId;
        const source = { realm: active.realm, record: active.record, unitId, loc };
        this.site(source);
        return source;
    }

    install(realm: Realm): GuestObject {
        this.initialize?.(realm);
        this.modules?.install(realm);
        installTest262Print(realm, this.output);
        const host = realm.createObject();
        const intrinsics = realm.modules.sourceIntrinsics();
        host.bootstrapDefine("AbstractModuleSource", {
            value: { kind: "object", object: intrinsics.abstractConstructor },
            writable: true,
            enumerable: true,
            configurable: true,
        });
        host.bootstrapDefine("global", {
            value: realm.globalThisValue,
            writable: true,
            enumerable: true,
            configurable: true,
        });
        realm.defineScriptGlobal("$262", {
            value: { kind: "object", object: host },
            writable: true,
            configurable: true,
        });
        realm.registerBuiltin(host, "detachArrayBuffer", 1, (_receiver, args, context, loc) => {
            const value = args[0] ?? UNDEFINED;
            if (
                value.kind !== "object" ||
                !(value.object instanceof GuestArrayBuffer) ||
                value.object.shared ||
                value.object.immutable
            ) {
                return languageFailure(
                    context.realm,
                    "TypeError",
                    "detachable ArrayBuffer required",
                    loc,
                );
            }
            // Rift's ordinary buffers have an undefined [[ArrayBufferDetachKey]].
            if (args.length > 1 && args[1].kind !== "undefined") {
                return languageFailure(context.realm, "TypeError", "incorrect detach key", loc);
            }
            value.object.detach();
            return normal();
        });
        realm.registerBuiltin(host, "createRealm", 0, (_receiver, _args, context, loc) => {
            // Realm bootstrap allocates hundreds of intrinsic objects. Charge
            // that work so a flat loop cannot allocate unbounded guest worlds.
            for (let step = 0; step < 1000; step++) {
                const budget = context.tick(loc);
                if (budget.type === "throw") {
                    return budget;
                }
            }
            const child = new Realm((_line: string) => {}, "script");
            const id = "realm" + this.realms.length;
            this.realms.push({ realm: child, id, parent: this.parent(loc) });
            this.realmIds.set(child, id);
            return normal({ kind: "object", object: this.install(child) });
        });
        realm.registerBuiltin(host, "evalScript", 1, (_receiver, args, context, loc) =>
            this.evaluate(realm, args[0] ?? UNDEFINED, context, loc),
        );
        realm.registerBuiltin(host, "gc", 0, (_receiver, _args, context, loc) =>
            languageFailure(
                context.realm,
                "TypeError",
                "host garbage collection is unavailable",
                loc,
            ),
        );
        return host;
    }

    private evaluate(
        realm: Realm,
        input: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        if (input.kind !== "string") {
            return languageFailure(realm, "TypeError", "evalScript requires source text", loc);
        }
        if (input.value.length > 100000) {
            return resourceFailure(
                "source-units",
                input.value.length,
                100000,
                "evalScript source exceeds 100000 UTF-16 units",
                loc,
            );
        }
        for (let index = 0; index < input.value.length; index++) {
            const budget = context.tick(loc);
            if (budget.type === "throw") {
                return budget;
            }
        }
        const id = "host-source" + this.sources.length;
        const prepared = prepareBoundedScript({ id, text: input.value }, realm);
        if (prepared.kind === "profile-rejected") {
            throw new Error("invalid Test262 Realm");
        }
        if (prepared.kind === "conflict") {
            return languageFailure(realm, "SyntaxError", prepared.diagnostic.message, loc);
        }
        if (prepared.kind === "blocked") {
            const rejection = prepared.rejection;
            if (rejection.kind === "resource-limit") {
                return resourceFailure(
                    rejection.guardCode,
                    rejection.count,
                    rejection.limit,
                    prepared.diagnostic.message,
                    loc,
                );
            }
            if (rejection.kind === "syntax-error") {
                return languageFailure(realm, "SyntaxError", prepared.diagnostic.message, loc);
            }
            return unsupportedFailure(
                "runtime.eval-source",
                "SyntaxError",
                prepared.diagnostic.message,
                loc,
            );
        }
        const parent = this.parent(loc);
        this.modules?.inheritScript(prepared.record, parent.record);
        this.sources.push({
            id,
            text: input.value,
            parent,
        });
        this.records.set(prepared.record, id);
        return evaluateHostScript(this.session, prepared.record, context).completion;
    }
}
