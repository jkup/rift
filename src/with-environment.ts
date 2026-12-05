import {
    normal,
    languageFailure,
    truthy,
    type GuestObject,
    type InternalBooleanCompletion,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import { wellKnownUnscopables } from "./symbols.js";
import type { Location } from "./syntax.js";

// Object Environment Record operations used by with. Declarations continue to
// belong to the surrounding variable or declarative environment.
export class WithEnvironmentRecord {
    constructor(readonly bindingObject: GuestObject) {}

    hasBinding(name: string, loc: Location, context: OperationContext): InternalBooleanCompletion {
        const found = this.bindingObject.internalHasProperty(name, loc, context);
        if (found.type === "throw" || !found.value) {
            return found;
        }
        const unscopables = this.bindingObject.internalGet(
            wellKnownUnscopables,
            { kind: "object", object: this.bindingObject },
            context,
            loc,
        );
        if (unscopables.type === "throw") {
            return unscopables;
        }
        if (unscopables.value.kind !== "object") {
            return { type: "normal", value: true };
        }
        const blocked = unscopables.value.object.internalGet(name, unscopables.value, context, loc);
        return blocked.type === "throw"
            ? blocked
            : { type: "normal", value: !truthy(blocked.value) };
    }

    getBindingValue(
        name: string,
        context: OperationContext,
        loc: Location,
        strict: boolean,
    ): ValueCompletion {
        const found = this.bindingObject.internalHasProperty(name, loc, context);
        if (found.type === "throw") {
            return found;
        }
        if (!found.value) {
            return strict
                ? languageFailure(context.realm, "ReferenceError", name + " is not defined", loc)
                : normal();
        }
        return this.bindingObject.internalGet(
            name,
            { kind: "object", object: this.bindingObject },
            context,
            loc,
        );
    }

    setMutableBinding(
        name: string,
        value: Value,
        context: OperationContext,
        loc: Location,
        strict: boolean,
    ): ValueCompletion {
        const found = this.bindingObject.internalHasProperty(name, loc, context);
        if (found.type === "throw") {
            return found;
        }
        if (!found.value && strict) {
            return languageFailure(context.realm, "ReferenceError", name + " is not defined", loc);
        }
        const written = this.bindingObject.internalSet(
            name,
            value,
            { kind: "object", object: this.bindingObject },
            context,
            loc,
        );
        if (written.type === "throw") {
            return written;
        }
        return !written.value && strict
            ? languageFailure(context.realm, "TypeError", "property is not writable: " + name, loc)
            : normal();
    }

    deleteBinding(
        name: string,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        return this.bindingObject.internalDelete(name, context, loc);
    }
}
