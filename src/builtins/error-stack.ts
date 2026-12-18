// Algorithm: https://tc39.es/proposal-error-stack-accessor/
import type { Realm } from "../realm.js";
import {
    GuestError,
    languageFailure,
    normal,
    UNDEFINED,
    type ValueCompletion,
} from "../runtime.js";
export function registerErrorStack(realm: Realm): void {
    const home = realm.getErrorPrototype("Error");
    const getter = realm.createBuiltin(
        "get stack",
        0,
        (receiver, _args, context, loc): ValueCompletion => {
            if (receiver.kind !== "object") {
                return languageFailure(
                    context.realm,
                    "TypeError",
                    "stack receiver must be an object",
                    loc,
                );
            }
            return receiver.object instanceof GuestError
                ? normal({ kind: "string", value: receiver.object.stackTrace })
                : normal();
        },
    );
    const setter = realm.createBuiltin(
        "set stack",
        1,
        (receiver, args, context, loc): ValueCompletion => {
            const value = args.length === 0 ? UNDEFINED : args[0];
            if (receiver.kind !== "object" || value.kind !== "string" || receiver.object === home) {
                return languageFailure(context.realm, "TypeError", "invalid stack assignment", loc);
            }
            const own = receiver.object.internalGetOwnProperty("stack", context, loc);
            if (own.type === "throw") {
                return own;
            }
            const defined =
                own.value === undefined
                    ? receiver.object.defineOwnProperty(
                          "stack",
                          { value, writable: true, enumerable: true, configurable: true },
                          context,
                          loc,
                      )
                    : receiver.object.internalSet("stack", value, receiver, context, loc);
            if (defined.type === "throw") {
                return defined;
            }
            return defined.value
                ? normal()
                : languageFailure(context.realm, "TypeError", "cannot set stack", loc);
        },
    );
    home.bootstrapDefine("stack", {
        get: { kind: "object", object: getter },
        set: { kind: "object", object: setter },
        configurable: true,
    });
}
