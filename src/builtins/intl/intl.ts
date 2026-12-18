import type { Realm } from "../../realm.js";
import { canonicalizeLocaleList } from "../../intl/locale-list.js";
import { arrayFromList } from "../../array-create.js";
import { wellKnownToStringTag } from "../../symbols.js";
import { UNDEFINED, type Value, type ValueCompletion } from "../../runtime.js";
import { registerLocale } from "./locale.js";

export function registerIntl(realm: Realm): void {
    const namespace = realm.createObject();
    namespace.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "Intl" },
        configurable: true,
    });
    realm.registerBuiltin(
        namespace,
        "getCanonicalLocales",
        1,
        (_receiver, args, context, loc): ValueCompletion => {
            const list = canonicalizeLocaleList(
                args.length === 0 ? UNDEFINED : args[0],
                context,
                loc,
            );
            if (list.type === "throw") {
                return list;
            }
            const values: Value[] = [];
            for (const value of list.value) {
                values.push({ kind: "string", value });
            }
            return arrayFromList(values, context, loc);
        },
    );
    registerLocale(realm, namespace);
    realm.defineScriptGlobal("Intl", {
        value: { kind: "object", object: namespace },
        writable: true,
        configurable: true,
    });
}
