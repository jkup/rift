import type { TemplateObjectExpr } from "./syntax.js";
import type { GuestArray } from "./array-object.js";
import type { Realm } from "./realm.js";
import { UNDEFINED, type OperationContext, type ThrowCompletion } from "./runtime.js";

export function createTemplateObject(
    site: TemplateObjectExpr,
    context: OperationContext,
    realm: Realm,
): { type: "normal"; value: GuestArray } | ThrowCompletion {
    const template = realm.createArray(),
        raw = realm.createArray();
    for (let i = 0; i < site.cooked.length; i++) {
        const tick = context.tick(site.loc);
        if (tick.type === "throw") {
            return tick;
        }
        const text = site.cooked[i];
        template.bootstrapDefine(String(i), {
            value: text === null ? UNDEFINED : { kind: "string", value: text },
            writable: false,
            enumerable: true,
            configurable: false,
        });
        raw.bootstrapDefine(String(i), {
            value: { kind: "string", value: site.raw[i] },
            writable: false,
            enumerable: true,
            configurable: false,
        });
    }
    raw.bootstrapDefine("length", { writable: false });
    raw.preventExtensions();
    template.bootstrapDefine("raw", {
        value: { kind: "object", object: raw },
        writable: false,
        enumerable: false,
        configurable: false,
    });
    template.bootstrapDefine("length", { writable: false });
    template.preventExtensions();
    return { type: "normal", value: template };
}
