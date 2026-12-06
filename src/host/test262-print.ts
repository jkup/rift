import type { Realm } from "../realm.js";
import { normal, UNDEFINED } from "../runtime.js";
import { toPrimitive } from "../primitive-conversion.js";
import { toString } from "../conversion.js";

export function installTest262Print(realm: Realm, output: (text: string) => void): void {
    // Async attempts already own a print hook for doneprintHandle.js. Preserve
    // that protocol; ordinary Test262 output is captured by the runner's pipes.
    if (realm.globalObject.getOwnProperty("print") !== undefined) {
        return;
    }
    realm.registerBuiltin(realm.globalObject, "print", 1, (_receiver, args, context, loc) => {
        const primitive = toPrimitive(
            args.length === 0 ? UNDEFINED : args[0],
            "string",
            context,
            loc,
        );
        if (primitive.type === "throw") {
            return primitive;
        }
        const message = toString(primitive.value, loc, context.realm);
        if (message.type === "throw") {
            return message;
        }
        output(message.value);
        return normal();
    });
}
