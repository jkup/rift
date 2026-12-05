import { WithEnvironmentRecord } from "../src/with-environment.js";
import { Realm } from "../src/realm.js";
import { wellKnownUnscopables } from "../src/symbols.js";
import {
    GuestObject,
    UNDEFINED,
    normal,
    languageFailure,
    sameValue,
    type InternalBooleanCompletion,
    type OperationContext,
    type PropertyKey,
    type Value,
    type ValueCompletion,
} from "../src/runtime.js";
import type { Location } from "../src/syntax.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
const realm = new Realm((_line: string) => {}, "script");
const loc = { line: 1, column: 1 };
const context: OperationContext = {
    realm,
    call: (_callee: Value, _receiver: Value, _args: Value[], _loc: Location): ValueCompletion => {
        throw new Error("unexpected call");
    },
    tick: (_loc: Location): ValueCompletion => normal(),
};
const sentinel = languageFailure(realm, "TypeError", "sentinel", loc);
const trace: string[] = [];
class ObservedObject extends GuestObject {
    abrupt = "";
    constructor(
        readonly label: string,
        parent: GuestObject | null = null,
    ) {
        super(parent);
    }
    override internalHasProperty(
        key: PropertyKey,
        site: Location,
        active?: OperationContext,
    ): InternalBooleanCompletion {
        trace.push(this.label + ".has:" + String(key));
        check(active === context, "has context");
        return this.abrupt === "has" ? sentinel : super.internalHasProperty(key, site, active);
    }
    override internalGet(
        key: PropertyKey,
        receiver: Value,
        active: OperationContext,
        site: Location,
    ): ValueCompletion {
        trace.push(
            this.label + ".get:" + (key === wellKnownUnscopables ? "@@unscopables" : String(key)),
        );
        check(active === context, "get context");
        check(receiver.kind === "object" && receiver.object === this, "get receiver");
        return this.abrupt === "get" ? sentinel : super.internalGet(key, receiver, active, site);
    }
    override internalSet(
        key: PropertyKey,
        value: Value,
        receiver: Value,
        active: OperationContext,
        site: Location,
    ): InternalBooleanCompletion {
        trace.push(this.label + ".set:" + String(key));
        check(active === context, "set context");
        check(receiver.kind === "object" && receiver.object === this, "set receiver");
        return this.abrupt === "set"
            ? sentinel
            : super.internalSet(key, value, receiver, active, site);
    }
    override internalDelete(
        key: PropertyKey,
        active?: OperationContext,
        site?: Location,
    ): InternalBooleanCompletion {
        trace.push(this.label + ".delete:" + String(key));
        check(active === context && site === loc, "delete context and location");
        return this.abrupt === "delete" ? sentinel : super.internalDelete(key, active, site);
    }
}
function data(object: GuestObject, key: PropertyKey, value: Value, writable = true): void {
    object.bootstrapDefine(key, { value, writable, enumerable: false, configurable: true });
}
function events(expected: string): void {
    check(trace.join(",") === expected, "events: " + trace.join(","));
    trace.length = 0;
}
function boolean(result: InternalBooleanCompletion, expected: boolean): void {
    check(result.type === "normal" && result.value === expected, "boolean result");
}
function value(result: ValueCompletion, expected: Value): void {
    check(result.type === "normal" && sameValue(result.value, expected), "value result");
}
function error(result: ValueCompletion, name: string): void {
    check(result.type === "throw" && result.diagnostic.name === name, name);
}
const inherited = new GuestObject(null);
data(inherited, "x", { kind: "number", value: 1 });
const object = new ObservedObject("object", inherited);
const blocked = new ObservedObject("blocked");
data(object, wellKnownUnscopables, { kind: "object", object: blocked });
const environment = new WithEnvironmentRecord(object);
boolean(environment.hasBinding("missing", loc, context), false);
events("object.has:missing");
boolean(environment.hasBinding("x", loc, context), true);
events("object.has:x,object.get:@@unscopables,blocked.get:x");
for (const entry of [
    UNDEFINED,
    { kind: "number", value: 0 },
    { kind: "string", value: "yes" },
] as Value[]) {
    data(blocked, "x", entry);
    boolean(environment.hasBinding("x", loc, context), entry.kind !== "string");
    events("object.has:x,object.get:@@unscopables,blocked.get:x");
}
value(environment.getBindingValue("x", context, loc, false), { kind: "number", value: 1 });
events("object.has:x,object.get:x");
value(environment.getBindingValue("missing", context, loc, false), UNDEFINED);
events("object.has:missing");
error(environment.getBindingValue("missing", context, loc, true), "ReferenceError");
events("object.has:missing");
data(object, wellKnownUnscopables, { kind: "boolean", value: true });
boolean(environment.hasBinding("x", loc, context), true);
events("object.has:x,object.get:@@unscopables");
value(
    environment.setMutableBinding("x", { kind: "number", value: 2 }, context, loc, false),
    UNDEFINED,
);
events("object.has:x,object.set:x");
value(environment.getBindingValue("x", context, loc, false), { kind: "number", value: 2 });
events("object.has:x,object.get:x");
value(environment.setMutableBinding("new", UNDEFINED, context, loc, false), UNDEFINED);
events("object.has:new,object.set:new");
error(environment.setMutableBinding("missing", UNDEFINED, context, loc, true), "ReferenceError");
events("object.has:missing");
data(object, "fixed", UNDEFINED, false);
value(environment.setMutableBinding("fixed", UNDEFINED, context, loc, false), UNDEFINED);
events("object.has:fixed,object.set:fixed");
error(environment.setMutableBinding("fixed", UNDEFINED, context, loc, true), "TypeError");
events("object.has:fixed,object.set:fixed");
boolean(environment.deleteBinding("x", context, loc), true);
events("object.delete:x");
for (const operation of ["has", "get", "set", "delete"]) {
    object.abrupt = operation;
    let result: ValueCompletion | InternalBooleanCompletion;
    if (operation === "set") {
        result = environment.setMutableBinding("x", UNDEFINED, context, loc, false);
    } else if (operation === "delete") {
        result = environment.deleteBinding("x", context, loc);
    } else {
        result = environment.hasBinding("x", loc, context);
    }
    check(result === sentinel, "exact abrupt completion: " + operation);
    trace.length = 0;
}
object.abrupt = "";
data(object, wellKnownUnscopables, { kind: "object", object: blocked });
blocked.abrupt = "get";
check(environment.hasBinding("x", loc, context) === sentinel, "exact unscopables abrupt");
events("object.has:x,object.get:@@unscopables,blocked.get:x");
console.log("With environment passed");
