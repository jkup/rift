import type { Realm } from "./realm.js";
import { GuestObject, languageFailure, normal } from "./runtime.js";
import { wellKnownToStringTag } from "./symbols.js";

// A host can associate a Module Source object with a synthetic module. The
// additional prototype between it and %AbstractModuleSource%.prototype belongs
// to the host's module type, even for a host that exposes no constructor.
export class ModuleSourceObject extends GuestObject {
    constructor(
        proto: GuestObject,
        readonly className: string,
    ) {
        super(proto);
    }
}

export class ModuleSourceIntrinsics {
    readonly abstractConstructor: GuestObject;
    readonly abstractPrototype: GuestObject;

    constructor(realm: Realm) {
        const base = realm.createBuiltinConstructor(
            "AbstractModuleSource",
            0,
            (_receiver, _args, context, loc) =>
                languageFailure(
                    context.realm,
                    "TypeError",
                    "AbstractModuleSource is abstract",
                    loc,
                ),
            (_callee, _newTarget, _args, context, loc) =>
                languageFailure(
                    context.realm,
                    "TypeError",
                    "AbstractModuleSource is abstract",
                    loc,
                ),
        );
        const proto = realm.createObject();
        base.bootstrapDefine("prototype", { value: { kind: "object", object: proto } });
        proto.bootstrapDefine("constructor", {
            value: { kind: "object", object: base },
            writable: true,
            configurable: true,
        });
        const getter = realm.createBuiltin(
            "get [Symbol.toStringTag]",
            0,
            (receiver, _args, _context, _loc) => {
                if (
                    receiver.kind !== "object" ||
                    !(receiver.object instanceof ModuleSourceObject)
                ) {
                    return normal();
                }
                return normal({ kind: "string", value: receiver.object.className });
            },
        );
        proto.bootstrapDefine(wellKnownToStringTag, {
            get: { kind: "object", object: getter },
            configurable: true,
        });
        this.abstractConstructor = base;
        this.abstractPrototype = proto;
    }
}
