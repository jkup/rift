import { JSONParser } from "../json-parser.js";
import { allocateBuffer } from "../binary-buffer.js";
import { GuestTypedArray } from "../typed-array-object.js";
import { SyntheticModuleRecord } from "../synthetic-module.js";
import { moduleSourceType } from "./module-source-type.js";
import { prepareModule } from "../module-record.js";
import type { ExecutableScript } from "../script-record.js";
import type { ModuleRequest } from "../module-syntax.js";
import type { ModuleLoadCompletion } from "../module-loading.js";
import type { ScriptSourceUnit } from "../script-metadata.js";
import type { Realm } from "../realm.js";
import type { Location } from "../syntax.js";
import { chargeByteSource, chargeScriptSource } from "../script-source-budget.js";
import {
    languageFailure,
    resourceFailure,
    unsupportedFailure,
    type OperationContext,
} from "../runtime.js";

// The embedding supplies resolution and reads. Canonical identities and parsed
// records stay in the owning Realm, so separate import paths share guest state.
export class ModuleSourceHost {
    constructor(
        private readonly realm: Realm,
        private readonly resolve: (referrer: string, request: ModuleRequest) => string | null,
        private readonly read: (id: string) => string | null,
        private readonly readBytes: ((id: string) => Uint8Array | null) | null = null,
    ) {}

    install(): void {
        // Keep resolution policy and reads, never the caller's parsed records.
        this.realm.initializeShadowRealm = (child: Realm, _loc: Location): void => {
            new ModuleSourceHost(child, this.resolve, this.read, this.readBytes).install();
        };
        this.realm.modules.supportedAttributes.add("type");
        this.realm.modules.loader = (
            referrer: ExecutableScript,
            request: ModuleRequest,
            context: OperationContext,
            loc: Location,
        ): ModuleLoadCompletion => this.load(referrer, request, context, loc);
    }

    prepare(
        unit: ScriptSourceUnit,
        context: OperationContext,
        loc: Location,
    ): ModuleLoadCompletion {
        if (context.realm !== this.realm) {
            throw new Error("foreign module host context");
        }
        const cached = this.realm.modules.source(unit.id);
        if (cached !== null) {
            return { type: "normal", module: cached };
        }
        const charged = chargeScriptSource(unit.text, context, loc);
        if (charged.type === "throw") {
            return charged;
        }
        const prepared = prepareModule(unit, this.realm);
        if (prepared.kind === "profile-rejected") {
            throw new Error("invalid module host Realm");
        }
        if (prepared.kind === "ready") {
            return {
                type: "normal",
                module: this.realm.modules.registerSource(unit.id, prepared.record),
            };
        }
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
            return languageFailure(this.realm, "SyntaxError", prepared.diagnostic.message, loc);
        }
        return unsupportedFailure(
            "runtime.module-source",
            "SyntaxError",
            prepared.diagnostic.message,
            loc,
        );
    }

    private prepareData(
        unit: ScriptSourceUnit,
        format: "json" | "text",
        context: OperationContext,
        loc: Location,
    ): ModuleLoadCompletion {
        const charged = chargeScriptSource(unit.text, context, loc);
        if (charged.type === "throw") {
            return charged;
        }
        const parsed =
            format === "json"
                ? new JSONParser(unit.text, context, loc).parse()
                : { type: "normal" as const, value: { kind: "string" as const, value: unit.text } };
        if (parsed.type === "throw") {
            return parsed;
        }
        const record = new SyntheticModuleRecord(this.realm, parsed.value);
        return {
            type: "normal",
            module: this.realm.modules.registerSource(unit.id, record, format),
        };
    }

    private prepareBytes(
        id: string,
        bytes: Uint8Array,
        context: OperationContext,
        loc: Location,
    ): ModuleLoadCompletion {
        const charged = chargeByteSource(bytes.length, context, loc);
        if (charged.type === "throw") {
            return charged;
        }
        const binary = this.realm.binary;
        const proto = binary.typedArrayPrototypes.get("Uint8");
        if (proto === undefined) {
            throw new Error("missing Uint8Array intrinsic");
        }
        const buffer = allocateBuffer(
            binary.arrayBufferPrototype,
            bytes.length,
            null,
            context,
            loc,
            "immutable",
        );
        if (buffer.type === "throw") {
            return buffer;
        }
        // Copy only the supplied view. The host may reuse or mutate its storage.
        for (let index = 0; index < bytes.length; index++) {
            buffer.value.bytes[index] = bytes[index];
        }
        const object = new GuestTypedArray(proto, buffer.value, 0, bytes.length, "Uint8");
        const record = new SyntheticModuleRecord(this.realm, { kind: "object", object });
        return { type: "normal", module: this.realm.modules.registerSource(id, record, "bytes") };
    }

    load(
        referrer: ExecutableScript,
        request: ModuleRequest,
        context: OperationContext,
        loc: Location,
    ): ModuleLoadCompletion {
        if (context.realm !== this.realm) {
            throw new Error("foreign module host context");
        }
        const id = this.resolve(referrer.inspect().unit.id, request);
        if (id === null) {
            return languageFailure(
                this.realm,
                "TypeError",
                "cannot resolve module: " + request.specifier,
                loc,
            );
        }
        const type = moduleSourceType(id, request, context, loc);
        if (type.type === "throw") {
            return type;
        }
        const cached = this.realm.modules.source(id, type.format);
        if (cached !== null) {
            return { type: "normal", module: cached };
        }
        if (type.format === "bytes") {
            const bytes = this.readBytes === null ? null : this.readBytes(id);
            if (bytes !== null) {
                return this.prepareBytes(id, bytes, context, loc);
            }
        } else {
            const text = this.read(id);
            if (text !== null) {
                return type.format === "javascript"
                    ? this.prepare({ id, text }, context, loc)
                    : this.prepareData({ id, text }, type.format, context, loc);
            }
        }
        return languageFailure(
            this.realm,
            "TypeError",
            "cannot load module: " + request.specifier,
            loc,
        );
    }
}
