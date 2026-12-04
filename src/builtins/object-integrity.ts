import type { Realm } from "../realm.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type GuestObject,
    type PropertyDescriptorUpdate,
    type ValueCompletion,
} from "../runtime.js";

export function registerObjectIntegrity(realm: Realm, constructor: GuestObject): void {
    registerIntegrityChanges(realm, constructor);
    registerIntegrityChecks(realm, constructor);
}

function registerIntegrityChanges(realm: Realm, constructor: GuestObject): void {
    for (const name of ["preventExtensions", "seal", "freeze"]) {
        realm.registerBuiltin(
            constructor,
            name,
            1,
            (_receiver, args, context, loc): ValueCompletion => {
                const input = args.length === 0 ? UNDEFINED : args[0];
                if (input.kind !== "object") {
                    return normal(input);
                }
                const tick = context.tick(loc);
                if (tick.type === "throw") {
                    return tick;
                }
                const object = input.object;
                const prevented = object.internalPreventExtensions(context, loc);
                if (prevented.type === "throw") {
                    return prevented;
                }
                if (!prevented.value) {
                    return languageFailure(
                        context.realm,
                        "TypeError",
                        "cannot prevent object extensions",
                        loc,
                    );
                }
                if (name === "preventExtensions") {
                    return normal(input);
                }
                const keys = object.internalOwnPropertyKeys(context, loc);
                if (keys.type === "throw") {
                    return keys;
                }
                for (const key of keys.value) {
                    const step = context.tick(loc);
                    if (step.type === "throw") {
                        return step;
                    }
                    const descriptor: PropertyDescriptorUpdate = { configurable: false };
                    if (name === "freeze") {
                        const currentResult = object.internalGetOwnProperty(key, context, loc);
                        if (currentResult.type === "throw") {
                            return currentResult;
                        }
                        const current = currentResult.value;
                        if (current === undefined) {
                            continue;
                        }
                        if (current.kind === "data") {
                            descriptor.writable = false;
                        }
                    }
                    const defined = object.defineOwnProperty(key, descriptor, context, loc);
                    if (defined.type === "throw") {
                        return defined;
                    }
                    if (!defined.value) {
                        return languageFailure(
                            context.realm,
                            "TypeError",
                            "cannot change object integrity",
                            loc,
                        );
                    }
                }
                return normal(input);
            },
        );
    }
}

function registerIntegrityChecks(realm: Realm, constructor: GuestObject): void {
    for (const name of ["isExtensible", "isSealed", "isFrozen"]) {
        realm.registerBuiltin(
            constructor,
            name,
            1,
            (_receiver, args, context, loc): ValueCompletion => {
                const input = args.length === 0 ? UNDEFINED : args[0];
                if (input.kind !== "object") {
                    return normal({ kind: "boolean", value: name !== "isExtensible" });
                }
                const extensibleResult = input.object.internalIsExtensible(context, loc);
                if (extensibleResult.type === "throw") {
                    return extensibleResult;
                }
                const extensible = extensibleResult.value;
                if (name === "isExtensible") {
                    return normal({ kind: "boolean", value: extensible });
                }
                if (extensible) {
                    return normal({ kind: "boolean", value: false });
                }
                const keys = input.object.internalOwnPropertyKeys(context, loc);
                if (keys.type === "throw") {
                    return keys;
                }
                for (const key of keys.value) {
                    const tick = context.tick(loc);
                    if (tick.type === "throw") {
                        return tick;
                    }
                    const descriptorResult = input.object.internalGetOwnProperty(key, context, loc);
                    if (descriptorResult.type === "throw") {
                        return descriptorResult;
                    }
                    const descriptor = descriptorResult.value;
                    if (
                        descriptor !== undefined &&
                        (descriptor.configurable ||
                            (name === "isFrozen" &&
                                descriptor.kind === "data" &&
                                descriptor.writable))
                    ) {
                        return normal({ kind: "boolean", value: false });
                    }
                }
                return normal({ kind: "boolean", value: true });
            },
        );
    }
}
