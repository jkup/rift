import { getPrototypeFromConstructor } from "../constructor-prototype.js";
import { toString } from "../conversion.js";
import { importModule } from "../import-call.js";
import { ModuleNamespace } from "../module-namespace.js";
import { toPrimitive } from "../primitive-conversion.js";
import { GuestPromise, intrinsicPromiseCapability } from "../promise.js";
import type { Realm } from "../realm.js";
import { chargeRealmCreation } from "../realm-budget.js";
import {
    GuestObject,
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import { shadowFailure, wrapShadowResult } from "../shadow-realm-value.js";
import { wellKnownToStringTag } from "../symbols.js";
import type { Location } from "../syntax.js";

class GuestShadowRealm extends GuestObject {
    constructor(
        proto: GuestObject,
        readonly child: Realm,
    ) {
        super(proto);
    }
}

function evaluate(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestShadowRealm)) {
        return languageFailure(context.realm, "TypeError", "invalid ShadowRealm receiver", loc);
    }
    const input = args[0] ?? UNDEFINED;
    if (input.kind !== "string") {
        return languageFailure(
            context.realm,
            "TypeError",
            "ShadowRealm.evaluate requires a string",
            loc,
        );
    }
    if (context.evaluateShadowRealm === undefined) {
        throw new Error("ShadowRealm execution unavailable");
    }
    return context.evaluateShadowRealm(receiver.object.child, input.value, loc);
}

function exportValue(
    namespace: Value,
    name: string,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (namespace.kind !== "object" || !(namespace.object instanceof ModuleNamespace)) {
        return languageFailure(context.realm, "TypeError", "module namespace required", loc);
    }
    const own = namespace.object.internalGetOwnProperty(name, context, loc);
    if (own.type === "throw") {
        return shadowFailure(own, context, loc);
    }
    if (own.value === undefined) {
        return languageFailure(context.realm, "TypeError", "missing module export", loc);
    }
    const result = namespace.object.internalGet(name, namespace, context, loc);
    return wrapShadowResult(result, context, loc);
}

function importValue(
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestShadowRealm)) {
        return languageFailure(context.realm, "TypeError", "invalid ShadowRealm receiver", loc);
    }
    // Specifier coercion is synchronous and precedes checking the export name.
    const primitive = toPrimitive(args[0] ?? UNDEFINED, "string", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const specifier = toString(primitive.value, loc, context.realm);
    if (specifier.type === "throw") {
        return specifier;
    }
    const name = args[1] ?? UNDEFINED;
    if (name.kind !== "string") {
        return languageFailure(
            context.realm,
            "TypeError",
            "module export name must be a string",
            loc,
        );
    }
    if (context.inShadowRealm === undefined) {
        throw new Error("ShadowRealm execution unavailable");
    }
    // Resolve relative to the invoking source in the child's module registry.
    const input: Value = { kind: "string", value: specifier.value };
    const loaded = context.inShadowRealm(receiver.object.child, (caller) =>
        importModule(caller.importReferrer(), input, UNDEFINED, context, loc),
    );
    if (loaded.type === "throw") {
        return shadowFailure(loaded, context, loc);
    }
    if (loaded.value.kind !== "object" || !(loaded.value.object instanceof GuestPromise)) {
        throw new Error("module load did not produce a promise");
    }
    // Use intrinsic reactions in the caller. Guest Promise hooks must never
    // receive the child namespace or its rejection reason.
    const inner: GuestPromise = loaded.value.object;
    const fulfilled = context.realm.createBuiltin("", 1, (_receiver, values, jobContext, jobLoc) =>
        exportValue(values[0] ?? UNDEFINED, name.value, jobContext, jobLoc),
    );
    const rejected = context.realm.createBuiltin("", 1, (_receiver, _args, jobContext, jobLoc) =>
        languageFailure(jobContext.realm, "TypeError", "ShadowRealm import failed", jobLoc),
    );
    return inner.then(
        intrinsicPromiseCapability(context.realm),
        { kind: "object", object: fulfilled },
        { kind: "object", object: rejected },
        context,
        loc,
    );
}

export function registerShadowRealm(realm: Realm): void {
    const constructor = realm.createBuiltinConstructor(
        "ShadowRealm",
        0,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", "ShadowRealm requires new", loc),
        (_callee, newTarget, _args, context, loc) => {
            const proto = getPrototypeFromConstructor(newTarget, "ShadowRealm", context, loc);
            if (proto.type === "throw") {
                return proto;
            }
            const budget = chargeRealmCreation(context, loc);
            if (budget.type === "throw") {
                return budget;
            }
            const child = context.realm.createShadowRealm(loc);
            return normal({ kind: "object", object: new GuestShadowRealm(proto.value, child) });
        },
    );
    const proto = realm.shadowRealmPrototype;
    constructor.bootstrapDefine("prototype", { value: { kind: "object", object: proto } });
    proto.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
    // Passing the named ValueCompletion functions directly as Builtin callbacks
    // makes pinned ScriptC emit a dynamic adapter for the wider Completion type.
    realm.registerBuiltin(proto, "evaluate", 1, (receiver, args, context, loc) =>
        evaluate(receiver, args, context, loc),
    );
    realm.registerBuiltin(proto, "importValue", 2, (receiver, args, context, loc) =>
        importValue(receiver, args, context, loc),
    );
    proto.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "ShadowRealm" },
        configurable: true,
    });
    realm.defineScriptGlobal("ShadowRealm", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
}
