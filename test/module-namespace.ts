import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { ModuleEnvironment } from "../src/module-environment.js";
import { ModuleNamespace, type ResolvedModuleBinding } from "../src/module-namespace.js";
import { Realm } from "../src/realm.js";
import { GuestSymbol, wellKnownToStringTag } from "../src/symbols.js";
import {
    GuestObject,
    UNDEFINED,
    normal,
    resourceFailure,
    sameValue,
    type InternalBooleanCompletion,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../src/runtime.js";
import type { Location } from "../src/syntax.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
function value(result: ValueCompletion, expected: Value): void {
    check(result.type === "normal" && sameValue(result.value, expected), "value");
}
function boolean(result: InternalBooleanCompletion, expected: boolean): void {
    check(result.type === "normal" && result.value === expected, "boolean");
}
const realm = new Realm((_line: string) => {}, "script");
const loc: Location = { line: 1, column: 2 };
let steps = 0;
let limit = 1000;
const context: OperationContext = {
    realm,
    call: (_callee: Value, _receiver: Value, _args: Value[], _loc: Location): ValueCompletion => {
        throw new Error("unexpected call");
    },
    tick: (site: Location): ValueCompletion => {
        steps++;
        return steps > limit
            ? resourceFailure("steps", steps, limit, "namespace enumeration", site)
            : normal();
    },
};
const environment = new ModuleEnvironment({ kind: "global", record: realm.globalEnvironment });
environment.createMutableBinding("live", loc);
const bindings = new Map<string, ResolvedModuleBinding>();
for (const name of ["z", "2", "10", "a", "\ue000", "\ud83d\ude00", ""]) {
    bindings.set(name, { environment, name: "live" });
}
const namespace = new ModuleNamespace(bindings);
const receiver: Value = { kind: "object", object: namespace };
const object: GuestObject = namespace;
bindings.clear();
boolean(object.internalHasProperty("a", loc, context), true);
boolean(object.internalHasProperty("missing", loc, context), false);
const tdz = object.internalGet("a", UNDEFINED, context, loc);
check(tdz.type === "throw" && tdz.diagnostic.name === "ReferenceError", "get TDZ");
const descriptorTdz = object.internalGetOwnProperty("a", context, loc);
check(
    descriptorTdz.type === "throw" && descriptorTdz.diagnostic.name === "ReferenceError",
    "descriptor TDZ",
);
const defineTdz = object.defineOwnProperty("a", { configurable: true }, context, loc);
check(
    defineTdz.type === "throw" && defineTdz.diagnostic.name === "ReferenceError",
    "TDZ precedes incompatible descriptor",
);
boolean(object.internalDelete("a", context, loc), false);
boolean(object.internalSet("a", UNDEFINED, receiver, context, loc), false);
value(object.internalGet("missing", receiver, context, loc), UNDEFINED);
environment.initializeBinding("live", { kind: "number", value: 1 }, context, loc);
value(object.internalGet("a", UNDEFINED, context, loc), { kind: "number", value: 1 });
const descriptor = object.internalGetOwnProperty("a", context, loc);
check(
    descriptor.type === "normal" &&
        descriptor.value?.kind === "data" &&
        descriptor.value.writable &&
        descriptor.value.enumerable &&
        !descriptor.value.configurable &&
        sameValue(descriptor.value.value, { kind: "number", value: 1 }),
    "export descriptor",
);
environment.setMutableBinding("live", { kind: "number", value: 2 }, context, loc);
value(object.internalGet("z", receiver, context, loc), { kind: "number", value: 2 });
boolean(object.defineOwnProperty("a", {}, context, loc), true);
boolean(
    object.defineOwnProperty(
        "a",
        {
            value: { kind: "number", value: 2 },
            writable: true,
            enumerable: true,
            configurable: false,
        },
        context,
        loc,
    ),
    true,
);
boolean(
    object.defineOwnProperty("a", { value: { kind: "number", value: 1 } }, context, loc),
    false,
);
boolean(object.defineOwnProperty("a", { writable: false }, context, loc), false);
boolean(object.defineOwnProperty("a", { enumerable: false }, context, loc), false);
boolean(object.defineOwnProperty("a", { configurable: true }, context, loc), false);
boolean(object.defineOwnProperty("a", { get: UNDEFINED }, context, loc), false);
boolean(object.defineOwnProperty("new", { value: UNDEFINED }, context, loc), false);
boolean(object.internalSet("new", UNDEFINED, receiver, context, loc), false);
boolean(
    object.internalSet("a", UNDEFINED, { kind: "object", object: new GuestObject() }, context, loc),
    false,
);
environment.setMutableBinding("live", { kind: "number", value: NaN }, context, loc);
boolean(
    object.defineOwnProperty("a", { value: { kind: "number", value: NaN } }, context, loc),
    true,
);
environment.setMutableBinding("live", { kind: "number", value: -0 }, context, loc);
boolean(
    object.defineOwnProperty("a", { value: { kind: "number", value: 0 } }, context, loc),
    false,
);
boolean(
    object.defineOwnProperty("a", { value: { kind: "number", value: -0 } }, context, loc),
    true,
);
value(object.internalGet(wellKnownToStringTag, receiver, context, loc), {
    kind: "string",
    value: "Module",
});
boolean(object.internalSet(wellKnownToStringTag, UNDEFINED, receiver, context, loc), false);
boolean(
    object.defineOwnProperty(
        wellKnownToStringTag,
        { value: { kind: "string", value: "Module" } },
        context,
        loc,
    ),
    true,
);
boolean(object.internalDelete(wellKnownToStringTag, context, loc), false);
boolean(object.internalDelete("missing", context, loc), true);
boolean(object.internalHasProperty(wellKnownToStringTag, loc, context), true);
const unknownSymbol = new GuestSymbol("absent");
boolean(object.internalHasProperty(unknownSymbol, loc, context), false);
boolean(object.defineOwnProperty(unknownSymbol, { value: UNDEFINED }, context, loc), false);
boolean(object.internalDelete(unknownSymbol, context, loc), true);
const prototype = object.internalGetPrototypeOf(context, loc);
check(prototype.type === "normal" && prototype.value === null, "null prototype");
boolean(object.internalSetPrototypeOf(null, context, loc), true);
boolean(object.internalSetPrototypeOf(new GuestObject(), context, loc), false);
boolean(object.internalIsExtensible(context, loc), false);
boolean(object.internalPreventExtensions(context, loc), true);
const keys = object.internalOwnPropertyKeys(context, loc);
check(
    keys.type === "normal" && keys.value.length === 8 && keys.value[7] === wellKnownToStringTag,
    "UTF-16 export order, then symbols",
);
if (keys.type === "normal") {
    const expected = ["", "10", "2", "a", "z", "\ud83d\ude00", "\ue000"];
    for (let index = 0; index < expected.length; index++) {
        check(keys.value[index] === expected[index], "export key order");
    }
    keys.value.length = 0;
}
check(object.ownPropertyKeys().length === 8, "keys are snapshots");
const child = new GuestObject(object);
value(child.internalGet("a", { kind: "object", object: child }, context, loc), {
    kind: "number",
    value: -0,
});
boolean(child.internalHasProperty("a", loc, context), true);
boolean(child.internalSet("a", UNDEFINED, { kind: "object", object: child }, context, loc), false);
limit = steps;
const stopped = object.internalOwnPropertyKeys(context, loc);
check(stopped.type === "throw" && stopped.origin.kind === "resource-limit", "enumeration budget");
realm.globalObject.bootstrapDefine("ns", {
    value: receiver,
    writable: false,
    enumerable: false,
    configurable: false,
});
for (const source of [
    "Object.prototype.toString.call(ns)==='[object Module]' && Object.getPrototypeOf(ns)===null",
    "Object.isSealed(ns) && !Object.isFrozen(ns) && !Object.isExtensible(ns)",
    "Object.seal(ns)===ns && Object.preventExtensions(ns)===ns",
    "(()=>{try{Object.freeze(ns);return false;}catch(e){return e instanceof TypeError;}})()",
    "(()=>{'use strict';try{ns.a=5;return false;}catch(e){return e instanceof TypeError;}})()",
    "(()=>{'use strict';try{delete ns.a;return false;}catch(e){return e instanceof TypeError;}})()",
    "!Reflect.set(ns,'a',5) && !Reflect.defineProperty(ns,'a',{writable:false})",
    "Object.getOwnPropertyNames(ns).join('|')==='|10|2|a|z|😀|\ue000'",
    "Object.keys(ns).join('|')==='|10|2|a|z|😀|\ue000' && Reflect.ownKeys(ns)[7]===Symbol.toStringTag",
    "(()=>{let d=Object.getOwnPropertyDescriptor(ns,'a');return d.writable&&d.enumerable&&!d.configurable&&Object.is(d.value,-0);})()",
    "Object.hasOwn(ns,'a') && 'a' in ns && !Object.hasOwn(ns,'missing')",
    "(()=>{let copy={...ns};return Object.is(copy.a,-0)&&Object.getOwnPropertyDescriptor(copy,'a').configurable;})()",
    "(()=>{let p=new Proxy(ns,{});return Object.is(p.a,-0)&&Object.keys(p).join('|')===Object.keys(ns).join('|');})()",
    "(()=>{let p=new Proxy(ns,{getOwnPropertyDescriptor(){return {value:1,writable:false,enumerable:true,configurable:false};}});try{Object.getOwnPropertyDescriptor(p,'a');return false;}catch(e){return e instanceof TypeError;}})()",
]) {
    const prepared = prepareBoundedScript({ id: "namespace reflection", text: source }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare " + source);
    }
    const result = evaluateScript(
        createScriptSession({ maxSteps: 10000, maxCalls: 64 }),
        prepared.record,
    ).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        source,
    );
}
console.log("Module namespaces passed");
