import type { Realm } from "../realm.js";
import { GuestProxy } from "../proxy-object.js";
import {
    UNDEFINED,
    normal,
    languageFailure,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../runtime.js";
import type { Location } from "../syntax.js";

function createProxy(args: Value[], context: OperationContext, loc: Location): ValueCompletion {
    const target = args[0] ?? UNDEFINED,
        handler = args[1] ?? UNDEFINED;
    if (target.kind !== "object" || handler.kind !== "object") {
        return languageFailure(
            context.realm,
            "TypeError",
            "Proxy target and handler must be objects",
            loc,
        );
    }
    const budget = context.tick(loc);
    return budget.type === "throw"
        ? budget
        : normal({
              kind: "object",
              object: new GuestProxy(target.object, handler.object, context.realm),
          });
}
export function registerProxy(realm: Realm): void {
    const constructor = realm.createBuiltinConstructor(
        "Proxy",
        2,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", "Proxy requires new", loc),
        (_callee, _newTarget, args, context, loc) => createProxy(args, context, loc),
    );
    realm.registerBuiltin(constructor, "revocable", 2, (_receiver, args, context, loc) => {
        const created = createProxy(args, context, loc);
        if (created.type === "throw") {
            return created;
        }
        if (created.value.kind !== "object" || !(created.value.object instanceof GuestProxy)) {
            throw new Error("Proxy creation invariant");
        }
        // The revoker releases the Proxy state after its first invocation.
        let state: import("../proxy-state.js").ProxyState | null = created.value.object.proxyState;
        const revoke = context.realm.createBuiltin("", 0, (_thisValue, _values, _active, _site) => {
            if (state !== null) {
                const captured = state;
                state = null;
                captured.revoke();
            }
            return normal();
        });
        const result = context.realm.createObject();
        result.bootstrapDefine("proxy", {
            value: created.value,
            writable: true,
            enumerable: true,
            configurable: true,
        });
        result.bootstrapDefine("revoke", {
            value: { kind: "object", object: revoke },
            writable: true,
            enumerable: true,
            configurable: true,
        });
        return normal({ kind: "object", object: result });
    });
    realm.defineScriptGlobal("Proxy", {
        value: { kind: "object", object: constructor },
        writable: true,
        configurable: true,
    });
}
