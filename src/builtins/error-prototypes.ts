import { errorNames } from "../error-names.js";
import { GuestObject, type ErrorName } from "../runtime.js";

export function bootstrapErrorPrototypes(
    objectPrototype: GuestObject,
    prototypes: Map<ErrorName, GuestObject>,
): void {
    const errorPrototype = new GuestObject(objectPrototype);
    for (const name of errorNames) {
        const proto = name === "Error" ? errorPrototype : new GuestObject(errorPrototype);
        proto.bootstrapDefine("name", {
            value: { kind: "string", value: name },
            writable: true,
            enumerable: false,
            configurable: true,
        });
        proto.bootstrapDefine("message", {
            value: { kind: "string", value: "" },
            writable: true,
            enumerable: false,
            configurable: true,
        });
        prototypes.set(name, proto);
    }
}
