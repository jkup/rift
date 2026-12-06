import {
    scriptGlobalKeys,
    objectMethods,
    objectConstructorKeys,
    prototypeMethodLength,
} from "./current-builtin-inventory.js";
import { readFileSync } from "node:fs";
import { Realm, type RealmProfile } from "../src/realm.js";
import { Evaluator } from "../src/evaluator.js";
import { run } from "../src/interpreter.js";
import { observe } from "../src/host/observation.js";
import {
    resolveStrictGlobalBinding,
    getStrictGlobalBinding,
    putStrictGlobalBinding,
} from "../src/global-environment.js";
import {
    Environment,
    GuestObject,
    UNDEFINED,
    normal,
    failure,
    sameValue,
    type Value,
    type Completion,
    type ValueCompletion,
    type OperationContext,
    type PropertyKey,
} from "../src/runtime.js";
import {
    wellKnownToPrimitive,
    wellKnownToStringTag,
    wellKnownHasInstance,
    wellKnownIterator,
    wellKnownUnscopables,
    wellKnownSpecies,
} from "../src/symbols.js";
import { toPrimitive } from "../src/primitive-conversion.js";
import { mapObject } from "../src/array-map.js";
const loc = { line: 1, column: 1 };
const legacyError = "legacy Realm required",
    crossError = "cross-profile callable invocation",
    unavailable = "Script execution unavailable";
function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function n(value: number): Value {
    return { kind: "number", value };
}
function obj(object: GuestObject): Value {
    return { kind: "object", object };
}
function object(value: Value): GuestObject {
    if (value.kind !== "object") {
        throw new Error("object expected");
    }
    return value.object;
}
function value(result: Completion, expected: Value): void {
    check(result.type === "normal" && sameValue(result.value, expected), "completion value");
}
function error(action: () => void, message: string): void {
    let caught = false;
    try {
        action();
    } catch (e) {
        if (!(e instanceof Error)) {
            throw new Error("non Error");
        }
        check(e.message === message, "host error: " + e.message);
        caught = true;
    }
    check(caught, "missing host error: " + message);
}
function guestError(result: ValueCompletion, name: string): void {
    check(
        result.type === "throw" &&
            result.diagnostic.name === name &&
            result.diagnostic.loc.line === 1 &&
            result.diagnostic.loc.column === 1 &&
            result.origin.kind === "engine-diagnostic",
        "guest error/location",
    );
}
function own(o: GuestObject, key: PropertyKey): Value {
    const d = o.getOwnProperty(key);
    if (d === undefined || d.kind !== "data") {
        throw new Error("missing own key");
    }
    return d.value;
}
function keys(o: GuestObject, expected: PropertyKey[]): void {
    const actual = o.ownPropertyKeys();
    check(actual.length === expected.length, "key count");
    for (let i = 0; i < actual.length; i++) {
        check(actual[i] === expected[i], "key order");
    }
}
function desc(
    o: GuestObject,
    key: PropertyKey,
    v: Value,
    w: boolean,
    e: boolean,
    c: boolean,
): void {
    const d = o.getOwnProperty(key);
    check(
        d !== undefined &&
            d.kind === "data" &&
            sameValue(d.value, v) &&
            d.writable === w &&
            d.enumerable === e &&
            d.configurable === c,
        "descriptor",
    );
}
function define(o: GuestObject, key: PropertyKey, v: Value): void {
    o.bootstrapDefine(key, { value: v, writable: true, enumerable: true, configurable: true });
}
function seed(a: Realm, name: string, v: Value): void {
    a.defineScriptGlobal(name, { value: v, writable: true, enumerable: true, configurable: true });
}
function stub(realm: Realm): OperationContext {
    return {
        realm,
        call: (_callee, _receiver, _args, _loc): ValueCompletion => {
            throw new Error("unexpected call");
        },
        tick: (_loc): ValueCompletion => {
            throw new Error("unexpected tick");
        },
    };
}
function invoke(v: Value, context: OperationContext): Completion {
    const f = object(v).callable;
    if (f === null || f.kind !== "builtin") {
        throw new Error("builtin expected");
    }
    return f.invoke(UNDEFINED, [], context, loc);
}
function log(a: Realm): Value {
    return own(
        object(
            a.profile === "legacy"
                ? a.global.bindings.get("console")!.value
                : own(a.globalObject, "console"),
        ),
        "log",
    );
}
function restored(e: Evaluator, realm: Realm): void {
    check(e.context.realm === realm && e.calls === 0 && e.depth === 0, "restored context/counters");
}
function method(
    a: Realm,
    o: GuestObject,
    key: PropertyKey,
    name: string,
    length: number,
    w: boolean = true,
): void {
    const v = own(o, key),
        f = object(v);
    desc(o, key, v, w, false, true);
    check(
        f.getPrototypeOf() === a.functionPrototype && f.callable !== null && f.callable.realm === a,
        "builtin owner",
    );
    keys(f, ["length", "name"]);
    desc(f, "name", { kind: "string", value: name }, false, false, true);
    desc(f, "length", n(length), false, false, true);
}
function inventory(a: Realm): void {
    const c = object(own(a.globalObject, "console")),
        num = object(own(a.globalObject, "Number"));
    check(
        c.getPrototypeOf() === a.objectPrototype &&
            c.callable === null &&
            num.getPrototypeOf() === a.functionPrototype &&
            num.callable !== null &&
            num !== a.numberPrototype,
        "namespaces",
    );
    keys(c, ["log"]);
    method(a, c, "log", "log", 0);
    const names = [
        "NaN",
        "POSITIVE_INFINITY",
        "NEGATIVE_INFINITY",
        "MAX_VALUE",
        "MIN_VALUE",
        "EPSILON",
        "MAX_SAFE_INTEGER",
        "MIN_SAFE_INTEGER",
    ];
    const values = [
        NaN,
        Infinity,
        -Infinity,
        1.7976931348623157e308,
        5e-324,
        2.220446049250313e-16,
        9007199254740991,
        -9007199254740991,
    ];
    const numberKeys = [
        "length",
        "name",
        "prototype",
        ...names,
        "isNaN",
        "isFinite",
        "isInteger",
        "isSafeInteger",
        "parseInt",
        "parseFloat",
    ];
    keys(num, numberKeys);
    for (let i = 0; i < names.length; i++) {
        desc(num, names[i], n(values[i]), false, false, false);
    }
    method(a, num, "isNaN", "isNaN", 1);
    method(a, num, "isFinite", "isFinite", 1);
    method(a, num, "isInteger", "isInteger", 1);
    method(a, num, "isSafeInteger", "isSafeInteger", 1);
    const prototypes = [
        a.objectPrototype,
        a.functionPrototype,
        a.arrayPrototype,
        a.booleanPrototype,
        a.numberPrototype,
        a.stringPrototype,
        a.symbolPrototype,
    ];
    const lists: PropertyKey[][] = [
        [
            "valueOf",
            "toString",
            "constructor",
            "hasOwnProperty",
            "propertyIsEnumerable",
            "isPrototypeOf",
            "__defineGetter__",
            "__defineSetter__",
            "__lookupGetter__",
            "__lookupSetter__",
            "__proto__",
            "toLocaleString",
        ],
        [
            "length",
            "name",
            "caller",
            "arguments",
            "bind",
            "call",
            "apply",
            "toString",
            "constructor",
            wellKnownHasInstance,
        ],
        [
            "length",
            "join",
            "toLocaleString",
            "toString",
            "push",
            "pop",
            "shift",
            "unshift",
            "reverse",
            "splice",
            "fill",
            "copyWithin",
            "slice",
            "concat",
            "sort",
            "toReversed",
            "toSorted",
            "toSpliced",
            "with",
            "flat",
            "flatMap",
            "at",
            "indexOf",
            "includes",
            "lastIndexOf",
            "every",
            "some",
            "find",
            "findIndex",
            "findLast",
            "findLastIndex",
            "reduce",
            "reduceRight",
            "constructor",
            "map",
            "forEach",
            "filter",
            "keys",
            "values",
            "entries",
            wellKnownUnscopables,
            wellKnownIterator,
        ],
        ["toString", "valueOf", "constructor"],
        [
            "toString",
            "valueOf",
            "toLocaleString",
            "toFixed",
            "toExponential",
            "toPrecision",
            "constructor",
        ],
        [
            "length",
            "toString",
            "valueOf",
            "at",
            "substring",
            "substr",
            "padStart",
            "padEnd",
            "repeat",
            "codePointAt",
            "trim",
            "trimStart",
            "trimEnd",
            "trimLeft",
            "trimRight",
            "toLowerCase",
            "toLocaleLowerCase",
            "toUpperCase",
            "toLocaleUpperCase",
            "normalize",
            "localeCompare",
            "concat",
            "lastIndexOf",
            "indexOf",
            "charAt",
            "charCodeAt",
            "slice",
            "split",
            "anchor",
            "big",
            "blink",
            "bold",
            "fixed",
            "fontcolor",
            "fontsize",
            "italics",
            "link",
            "small",
            "strike",
            "sub",
            "sup",
            "isWellFormed",
            "toWellFormed",
            "match",
            "search",
            "replace",
            "replaceAll",
            "matchAll",
            "constructor",
            "includes",
            "startsWith",
            "endsWith",
            wellKnownIterator,
        ],
        [
            "toString",
            "valueOf",
            "constructor",
            "description",
            wellKnownToPrimitive,
            wellKnownToStringTag,
        ],
    ];
    for (let i = 0; i < prototypes.length; i++) {
        const p = prototypes[i];
        keys(p, lists[i]);
        check(p.getPrototypeOf() === (i === 0 ? null : a.objectPrototype), "prototype chain");
        for (const k of lists[i]) {
            if (typeof k === "string" && k !== "name" && k !== "length") {
                if (i === 1 && (k === "caller" || k === "arguments")) {
                    const d = p.getOwnProperty(k),
                        other = p.getOwnProperty("caller");
                    check(
                        d !== undefined &&
                            d.kind === "accessor" &&
                            !d.enumerable &&
                            d.configurable &&
                            d.get.kind === "object" &&
                            d.set === d.get &&
                            other !== undefined &&
                            other.kind === "accessor" &&
                            d.get === other.get,
                        "restricted descriptors",
                    );
                } else if (i === 0 && k === "__proto__") {
                    const d = p.getOwnProperty(k);
                    check(
                        d !== undefined &&
                            d.kind === "accessor" &&
                            d.get.kind === "object" &&
                            d.set.kind === "object" &&
                            !d.enumerable &&
                            d.configurable,
                        "legacy prototype descriptor",
                    );
                } else if (i === 6 && k === "description") {
                    const d = p.getOwnProperty(k);
                    check(
                        d !== undefined &&
                            d.kind === "accessor" &&
                            d.get.kind === "object" &&
                            d.set.kind === "undefined" &&
                            !d.enumerable &&
                            d.configurable,
                        "Symbol description accessor",
                    );
                } else if (i === 6 && k === "constructor") {
                    const v = own(p, k),
                        f = object(v);
                    desc(p, k, v, true, false, true);
                    desc(a.globalObject, "Symbol", v, true, false, true);
                    desc(f, "prototype", obj(p), false, false, false);
                    desc(f, "name", { kind: "string", value: "Symbol" }, false, false, true);
                    desc(f, "length", n(0), false, false, true);
                    keys(f, [
                        "length",
                        "name",
                        "prototype",
                        "for",
                        "keyFor",
                        "asyncDispose",
                        "asyncIterator",
                        "dispose",
                        "hasInstance",
                        "isConcatSpreadable",
                        "iterator",
                        "match",
                        "matchAll",
                        "replace",
                        "search",
                        "species",
                        "split",
                        "toPrimitive",
                        "toStringTag",
                        "unscopables",
                    ]);
                    method(a, f, "for", "for", 1);
                    method(a, f, "keyFor", "keyFor", 1);
                    const slot = f.constructorSlot;
                    check(
                        f.getPrototypeOf() === a.functionPrototype &&
                            f.callable !== null &&
                            f.callable.realm === a &&
                            slot !== null &&
                            slot.kind === "builtin-constructor" &&
                            slot.realm === a &&
                            slot.callable === f.callable,
                        "Symbol callable and rejecting construct slot",
                    );
                } else if (k === "constructor") {
                    check(
                        i === 0 || i === 1 || i === 2 || i === 3 || i === 4 || i === 5,
                        "supported prototype constructors",
                    );
                    let name: "Array" | "Boolean" | "Function" | "Number" | "Object" | "String";
                    if (i === 0) {
                        name = "Object";
                    } else if (i === 1) {
                        name = "Function";
                    } else if (i === 2) {
                        name = "Array";
                    } else if (i === 3) {
                        name = "Boolean";
                    } else if (i === 4) {
                        name = "Number";
                    } else {
                        name = "String";
                    }
                    const v = own(p, k);
                    const f = object(v);
                    const callable = f.callable;
                    const slot = f.constructorSlot;
                    desc(p, k, v, true, false, true);
                    desc(a.globalObject, name, v, true, false, true);
                    if (name === "Number") {
                        keys(f, numberKeys);
                    } else if (name === "Array") {
                        keys(f, [
                            "length",
                            "name",
                            "prototype",
                            "isArray",
                            "of",
                            "from",
                            "fromAsync",
                            wellKnownSpecies,
                        ]);
                    } else if (name === "Object") {
                        keys(f, objectConstructorKeys());
                    } else if (name === "String") {
                        keys(f, [
                            "length",
                            "name",
                            "prototype",
                            "fromCharCode",
                            "fromCodePoint",
                            "raw",
                        ]);
                    } else {
                        keys(f, ["length", "name", "prototype"]);
                    }
                    if (name === "Array") {
                        method(a, f, "isArray", "isArray", 1);
                        method(a, f, "of", "of", 0);
                        method(a, f, "from", "from", 1);
                        method(a, f, "fromAsync", "fromAsync", 1);
                    }
                    if (name === "Object") {
                        for (const expected of objectMethods) {
                            method(a, f, expected.name, expected.name, expected.length);
                        }
                    }
                    desc(f, "name", { kind: "string", value: name }, false, false, true);
                    desc(f, "length", n(1), false, false, true);
                    desc(f, "prototype", obj(p), false, false, false);
                    check(
                        f.getPrototypeOf() === a.functionPrototype &&
                            callable !== null &&
                            callable.kind === "builtin" &&
                            callable.realm === a &&
                            slot !== null &&
                            slot.kind === "builtin-constructor" &&
                            slot.realm === a &&
                            slot.callable === callable,
                        "formatting constructor graph and matching slots",
                    );
                    check(
                        f.getOwnProperty("caller") === undefined &&
                            f.getOwnProperty("arguments") === undefined,
                        "constructor inherited restrictions",
                    );
                } else {
                    let methodName: string;
                    if (k === "trimLeft") {
                        methodName = "trimStart";
                    } else if (k === "trimRight") {
                        methodName = "trimEnd";
                    } else {
                        methodName = k;
                    }
                    method(a, p, k, methodName, prototypeMethodLength(k, i === 4));
                }
            }
        }
    }
    desc(a.functionPrototype, "name", { kind: "string", value: "" }, false, false, true);
    desc(a.functionPrototype, "length", n(0), false, false, true);
    check(
        a.functionPrototype.callable !== null && a.functionPrototype.callable.realm === a,
        "inline owner",
    );
    const hasInstance = own(a.functionPrototype, wellKnownHasInstance),
        hasInstanceFunction = object(hasInstance);
    desc(a.functionPrototype, wellKnownHasInstance, hasInstance, false, false, false);
    check(
        hasInstanceFunction.getPrototypeOf() === a.functionPrototype &&
            hasInstanceFunction.callable !== null &&
            hasInstanceFunction.callable.realm === a &&
            hasInstanceFunction.constructorSlot === null &&
            hasInstanceFunction.getOwnProperty("prototype") === undefined,
        "hasInstance owner and slots",
    );
    keys(hasInstanceFunction, ["length", "name"]);
    desc(
        hasInstanceFunction,
        "name",
        { kind: "string", value: "[Symbol.hasInstance]" },
        false,
        false,
        true,
    );
    desc(hasInstanceFunction, "length", n(1), false, false, true);
    desc(a.arrayPrototype, "length", n(0), true, false, false);
    desc(a.stringPrototype, "length", n(0), false, false, false);
    desc(
        a.arrayPrototype,
        wellKnownUnscopables,
        own(a.arrayPrototype, wellKnownUnscopables),
        false,
        false,
        true,
    );
    method(a, a.arrayPrototype, wellKnownIterator, "values", 0);
    check(
        sameValue(own(a.arrayPrototype, wellKnownIterator), own(a.arrayPrototype, "values")),
        "Array iterator alias",
    );
    method(a, a.stringPrototype, wellKnownIterator, "[Symbol.iterator]", 0);
    method(a, a.symbolPrototype, wellKnownToPrimitive, "[Symbol.toPrimitive]", 1, false);
    desc(
        a.symbolPrototype,
        wellKnownToStringTag,
        { kind: "string", value: "Symbol" },
        false,
        false,
        true,
    );
    check(!a.objectPrototype.setPrototypeOf(a.createObject()).value, "immutable object root");
    check(
        !a.booleanPrototype.booleanData &&
            a.numberPrototype.numberData === 0 &&
            a.stringPrototype.stringData === "",
        "primitive slots",
    );
    check(
        a.createObject().getPrototypeOf() === a.objectPrototype &&
            a.createArray().getPrototypeOf() === a.arrayPrototype &&
            a.createBooleanObject(true).getPrototypeOf() === a.booleanPrototype &&
            a.createNumberObject(1).getPrototypeOf() === a.numberPrototype &&
            a.createStringObject("a").getPrototypeOf() === a.stringPrototype &&
            a.createSymbolObject(wellKnownToPrimitive).getPrototypeOf() === a.symbolPrototype,
        "factories",
    );
}
function row(id: string, name: string, initial: number): void {
    let output = "";
    let outputCalls = 0;
    const a = new Realm((line: string) => {
            output += line;
            outputCalls++;
        }, "script"),
        b = new Realm((line: string) => {
            output += line;
            outputCalls++;
        }, "script");
    const x = new Realm((line: string) => {
            output += line;
            outputCalls++;
        }),
        y = new Realm((line: string) => {
            output += line;
            outputCalls++;
        }, "legacy");
    const e = new Evaluator(x),
        context = stub(a),
        first = n(initial),
        next = n(initial === 7 ? 11 : 7);
    const legacyGlobals = ["undefined", "NaN", "Infinity", "console", "Number"];
    const globals = scriptGlobalKeys;
    switch (id) {
        case "B01": {
            for (const l of [x, y]) {
                check(
                    l.functionPrototype.getOwnProperty(wellKnownHasInstance) === undefined,
                    "legacy hasInstance absent",
                );
            }
            for (const l of [x, y]) {
                let i = 0;
                for (const [key, binding] of l.global.bindings) {
                    check(
                        key === legacyGlobals[i] &&
                            binding.initialized &&
                            binding.mutable === i >= 3,
                        "legacy bindings",
                    );
                    if (i === 0) {
                        check(binding.value.kind === "undefined", "undefined");
                    }
                    if (i === 1) {
                        check(sameValue(binding.value, n(NaN)), "NaN");
                    }
                    if (i === 2) {
                        check(sameValue(binding.value, n(Infinity)), "Infinity");
                    }
                    i++;
                }
                check(i === 5, "five legacy globals");
            }
            const env = new Environment(null);
            x.global = env;
            check(x.global === env, "replace global");
            const r = run("let " + name + "=" + initial + ";", x);
            check(r.phase === "runtime" && r.completion.type === "normal", "legacy run");
            check(sameValue(x.global.bindings.get(name)!.value, first), "legacy binding");
            error(() => {
                new Realm((_line: string) => {
                    throw new Error("output");
                }, "bad" as RealmProfile);
            }, "invalid Realm profile");
            error(() => {
                x.installGlobal(name, first, true);
            }, "invalid bootstrap global");
            break;
        }
        case "B02": {
            keys(a.globalObject, globals);
            check(
                a.globalObject.getPrototypeOf() === a.objectPrototype &&
                    a.globalObject.callable === null &&
                    a.globalObject.isExtensible(),
                "global shape",
            );
            check(
                object(a.globalThisValue) === a.globalObject &&
                    object(a.globalEnvironment.getThisBinding()) === a.globalObject,
                "same this object",
            );
            for (let i = 0; i < globals.length; i++) {
                let globalValue: Value;
                if (i === 0) {
                    globalValue = UNDEFINED;
                } else if (i === 1) {
                    globalValue = n(NaN);
                } else if (i === 2) {
                    globalValue = n(Infinity);
                } else {
                    globalValue = own(a.globalObject, globals[i]);
                }
                desc(a.globalObject, globals[i], globalValue, i >= 3, false, i >= 3);
            }
            check(
                sameValue(own(a.globalObject, "globalThis"), a.globalThisValue),
                "globalThis property",
            );
            error(() => {
                a.installGlobal(name, first, true);
            }, "invalid bootstrap global");
            break;
        }
        case "B03":
            inventory(a);
            break;
        case "B04": {
            const left = [
                a.objectPrototype,
                a.functionPrototype,
                a.arrayPrototype,
                a.booleanPrototype,
                a.numberPrototype,
                a.stringPrototype,
                a.symbolPrototype,
                a.globalObject,
                object(own(a.globalObject, "console")),
                object(own(a.globalObject, "Number")),
                x.objectPrototype,
                x.functionPrototype,
                x.arrayPrototype,
                x.booleanPrototype,
                x.numberPrototype,
                x.stringPrototype,
                x.symbolPrototype,
                object(x.global.bindings.get("console")!.value),
                object(x.global.bindings.get("Number")!.value),
            ];
            const right = [
                b.objectPrototype,
                b.functionPrototype,
                b.arrayPrototype,
                b.booleanPrototype,
                b.numberPrototype,
                b.stringPrototype,
                b.symbolPrototype,
                b.globalObject,
                object(own(b.globalObject, "console")),
                object(own(b.globalObject, "Number")),
                y.objectPrototype,
                y.functionPrototype,
                y.arrayPrototype,
                y.booleanPrototype,
                y.numberPrototype,
                y.stringPrototype,
                y.symbolPrototype,
                object(y.global.bindings.get("console")!.value),
                object(y.global.bindings.get("Number")!.value),
            ];
            for (let i = 0; i < left.length; i++) {
                check(left[i] !== right[i], "fresh objects");
                for (const key of left[i].ownPropertyKeys()) {
                    const ld = left[i].getOwnProperty(key),
                        rd = right[i].getOwnProperty(key);
                    if (ld !== undefined && ld.kind === "accessor") {
                        if (i === 0 && key === "__proto__") {
                            check(
                                rd !== undefined &&
                                    rd.kind === "accessor" &&
                                    ld.get.kind === "object" &&
                                    rd.get.kind === "object" &&
                                    ld.set.kind === "object" &&
                                    rd.set.kind === "object" &&
                                    ld.get.object !== rd.get.object &&
                                    ld.set.object !== rd.set.object &&
                                    !ld.enumerable &&
                                    !rd.enumerable &&
                                    ld.configurable &&
                                    rd.configurable,
                                "fresh legacy prototype accessors",
                            );
                            continue;
                        }
                        if (i === 6 && key === "description") {
                            check(
                                rd !== undefined &&
                                    rd.kind === "accessor" &&
                                    ld.get.kind === "object" &&
                                    rd.get.kind === "object" &&
                                    ld.get.object !== rd.get.object &&
                                    ld.set.kind === "undefined" &&
                                    rd.set.kind === "undefined" &&
                                    !ld.enumerable &&
                                    !rd.enumerable &&
                                    ld.configurable &&
                                    rd.configurable,
                                "fresh Symbol description getters",
                            );
                            continue;
                        }
                        check(
                            i === 1 && (key === "caller" || key === "arguments"),
                            "only restricted accessors",
                        );
                        const lc = left[i].getOwnProperty("caller"),
                            rc = right[i].getOwnProperty("caller");
                        check(
                            rd !== undefined &&
                                rd.kind === "accessor" &&
                                !ld.enumerable &&
                                ld.configurable &&
                                !rd.enumerable &&
                                rd.configurable &&
                                ld.get.kind === "object" &&
                                rd.get.kind === "object" &&
                                ld.get.object !== rd.get.object &&
                                ld.set === ld.get &&
                                rd.set === rd.get &&
                                lc !== undefined &&
                                lc.kind === "accessor" &&
                                lc.get === ld.get &&
                                rc !== undefined &&
                                rc.kind === "accessor" &&
                                rc.get === rd.get,
                            "fresh restricted endpoints",
                        );
                    } else {
                        const l = own(left[i], key),
                            r = own(right[i], key);
                        if (l.kind === "object") {
                            check(r.kind === "object" && l.object !== r.object, "fresh methods");
                        }
                    }
                }
            }
            check(
                a.symbolPrototype.ownPropertyKeys()[4] === wellKnownToPrimitive &&
                    b.symbolPrototype.ownPropertyKeys()[4] === wellKnownToPrimitive,
                "canonical symbol",
            );
            seed(a, name, first);
            guestError(b.readScriptGlobal(name, context, loc), "ReferenceError");
            break;
        }
        case "B05":
            error(() => {
                // oxlint-disable-next-line no-unused-expressions -- The property read itself must throw; its value is intentionally unused.
                a.global;
            }, legacyError);
            error(() => {
                a.global = x.global;
            }, legacyError);
            error(() => {
                // oxlint-disable-next-line no-unused-expressions -- The property read itself must throw; its value is intentionally unused.
                x.globalObject;
            }, "Script Realm required");
            error(() => {
                // oxlint-disable-next-line no-unused-expressions -- The property read itself must throw; its value is intentionally unused.
                x.globalEnvironment;
            }, "Script Realm required");
            error(() => {
                // oxlint-disable-next-line no-unused-expressions -- The property read itself must throw; its value is intentionally unused.
                x.globalThisValue;
            }, "Script Realm required");
            break;
        case "B06":
            seed(a, name, first);
            value(a.readScriptGlobal(name, context, loc), first);
            desc(a.globalObject, name, first, true, true, true);
            seed(a, name, next);
            value(a.readScriptGlobal(name, context, loc), next);
            a.globalObject.preventExtensions();
            error(
                () => {
                    seed(a, name + "new", first);
                },
                "invalid internal property definition: " + name + "new",
            );
            check(a.globalObject.getOwnProperty(name + "new") === undefined, "no failed seed");
            break;
        case "B07": {
            const r = resolveStrictGlobalBinding(a.globalEnvironment, name, loc);
            if (r.type === "throw") {
                throw new Error("resolve");
            }
            seed(a, name, first);
            guestError(putStrictGlobalBinding(r.reference, next, context), "ReferenceError");
            guestError(getStrictGlobalBinding(r.reference, context), "ReferenceError");
            value(a.readScriptGlobal(name, context, loc), first);
            break;
        }
        case "B08": {
            seed(a, name, first);
            const r = resolveStrictGlobalBinding(a.globalEnvironment, name, loc);
            if (r.type === "throw") {
                throw new Error("resolve");
            }
            value(a.globalEnvironment.createMutableBinding(name, loc, context.realm), UNDEFINED);
            guestError(getStrictGlobalBinding(r.reference, context), "ReferenceError");
            seed(a, name, first);
            guestError(a.readScriptGlobal(name, context, loc), "ReferenceError");
            value(a.globalEnvironment.initializeBinding(name, next, context, loc), UNDEFINED);
            value(getStrictGlobalBinding(r.reference, context), next);
            desc(a.globalObject, name, first, true, true, true);
            guestError(b.readScriptGlobal(name, context, loc), "ReferenceError");
            break;
        }
        case "B09":
            for (const source of ["let " + name + "=" + initial + ";", "return 1;", ""]) {
                error(() => {
                    run(source, a);
                }, legacyError);
            }
            check(
                run("", x).phase === "runtime" && run("return 1;", x).phase === "parse",
                "legacy neighbors",
            );
            break;
        case "B10":
            for (const source of ["let " + name + "=" + initial + ";", "return 1;", ""]) {
                error(() => {
                    observe(source, a, "body-observation", "unit");
                }, legacyError);
                const p = observe(source, a, "parser-observation", "unit"),
                    q = observe(source, x, "parser-observation", "unit");
                check(
                    JSON.stringify(p) === JSON.stringify(q) && !p.bodyEvaluated,
                    "neutral parser",
                );
                check(
                    p.observation.kind === (source === "return 1;" ? "syntax-error" : "normal"),
                    "literal parser result",
                );
            }
            for (const mode of ["parser-observation", "body-observation"] as const) {
                error(() => {
                    observe("return 1;", a, mode, "unit", { steps: -1, calls: 0 });
                }, "observation limits must be nonnegative safe integers");
            }
            break;
        case "B11":
            error(() => {
                new Evaluator(a);
            }, legacyError);
            error(() => {
                a.createGuestFunction([], [], x.global, null);
            }, legacyError);
            error(() => {
                a.createGuestFunction([], [], x.global, {
                    source: { text: "" },
                    start: -1,
                    end: 0,
                });
            }, legacyError);
            a.createBuiltin("allowed", 0, (_r, _a, _c, _l): Completion => {
                throw new Error("callback");
            });
            break;
        case "B12": {
            const foreign = log(a),
                saved = own(a.functionPrototype, "call");
            for (const limit of [64, 0]) {
                e.maxCalls = limit;
                for (const f of [foreign, saved, obj(a.functionPrototype)]) {
                    error(() => {
                        e.call(f, UNDEFINED, [{ kind: "string", value: "bad" }], loc);
                    }, crossError);
                    restored(e, x);
                    check(e.steps === 0, "zero budget effects");
                }
            }
            a.functionPrototype.internalDelete("call");
            error(() => {
                e.call(saved, UNDEFINED, [], loc);
            }, crossError);
            const r = e.call(n(1), UNDEFINED, [], loc);
            guestError(r, "TypeError");
            break;
        }
        case "B13":
            error(() => {
                e.call(
                    own(x.functionPrototype, "call"),
                    log(a),
                    [UNDEFINED, { kind: "string", value: "bad" }],
                    loc,
                );
            }, crossError);
            restored(e, x);
            check(e.steps === 0, "forwarding adds no ticks");
            break;
        case "B14":
            for (const f of [log(a), obj(a.functionPrototype), own(a.functionPrototype, "call")]) {
                error(() => {
                    invoke(f, stub(x));
                }, crossError);
                error(() => {
                    invoke(f, context);
                }, unavailable);
            }
            error(() => {
                invoke(log(x), context);
            }, crossError);
            break;
        case "B15":
            for (const f of [log(x), obj(x.createGuestFunction([], [], x.global, null))]) {
                error(() => {
                    seed(a, name, f);
                }, "cross-profile callable transfer");
                check(a.globalObject.getOwnProperty(name) === undefined, "no foreign seed");
            }
            seed(a, name, log(b));
            error(() => {
                invoke(own(a.globalObject, name), context);
            }, unavailable);
            x.global.bindings.set(name, { value: log(a), initialized: true, mutable: true });
            error(() => {
                e.call(x.global.bindings.get(name)!.value, UNDEFINED, [], loc);
            }, crossError);
            restored(e, x);
            break;
        case "B16": {
            const r = run("function f(){return this;} function g(){throw " + initial + ";}", y);
            check(r.phase === "runtime", "guest factories");
            value(e.call(y.global.bindings.get("f")!.value, first, [], loc), first);
            restored(e, x);
            check(e.steps === 2, "guest receiver ticks");
            const alloc = y.createBuiltin("alloc", 0, (_r, _a, c, _l) =>
                normal(obj(c.realm.createObject())),
            );
            const allocated = e.call(obj(alloc), UNDEFINED, [], loc);
            check(
                allocated.type === "normal" &&
                    object(allocated.value).getPrototypeOf() === y.objectPrototype,
                "defining allocation",
            );
            restored(e, x);
            const thrown = e.call(y.global.bindings.get("g")!.value, UNDEFINED, [], loc);
            check(thrown.type === "throw" && sameValue(thrown.value, first), "guest throw value");
            restored(e, x);
            check(e.steps === 4, "throw ticks");
            const abrupt = failure("Sentinel", "original", loc),
                sentinel = new Error("sentinel");
            const guest = y.createBuiltin("abrupt", 0, (_r, _a, _c, _l) => abrupt);
            check(e.call(obj(guest), UNDEFINED, [], loc) === abrupt, "original abrupt identity");
            const host = y.createBuiltin("host", 0, (_r, _a, _c, _l): Completion => {
                throw sentinel;
            });
            let caught = false;
            try {
                e.call(obj(host), UNDEFINED, [], loc);
            } catch (err) {
                check(err instanceof Error && err === sentinel, "host identity");
                caught = true;
            }
            check(caught, "host thrown");
            restored(e, x);
            const direct = y.createBuiltin("direct", 0, (_r, _a, c, _l) =>
                normal(obj(c.realm.createObject())),
            );
            const d = invoke(obj(direct), stub(x));
            check(
                d.type === "normal" && object(d.value).getPrototypeOf() === x.objectPrototype,
                "direct context preserved",
            );
            e.maxCalls = 0;
            const limited = e.call(obj(alloc), UNDEFINED, [], loc);
            check(
                limited.type === "throw" && limited.origin.kind === "resource-limit",
                "legacy budget",
            );
            restored(e, x);
            break;
        }
        case "B17": {
            let effects = 0;
            const foreign = log(a);
            const nested = x.createObject();
            define(nested, name, foreign);
            const outer = y.createBuiltin("outer", 0, (_r, _a, c, l) => {
                effects++;
                return c.call(own(nested, name), UNDEFINED, [], l);
            });
            error(() => {
                e.call(obj(outer), UNDEFINED, [], loc);
            }, crossError);
            restored(e, x);
            check(effects === 1, "outer effects retained");
            const hook = x.createObject();
            define(hook, wellKnownToPrimitive, foreign);
            error(() => {
                toPrimitive(obj(hook), "number", e.context, loc);
            }, crossError);
            restored(e, x);
            check(e.steps === 1, "coercion tick retained");
            const array = x.createArray();
            define(array, "0", first);
            error(() => {
                mapObject(array, foreign, UNDEFINED, e.context, loc);
            }, crossError);
            restored(e, x);
            const returned = y.createBuiltin("returned", 0, (_r, _a, _c, _l) => normal(foreign));
            const result = e.call(obj(returned), UNDEFINED, [], loc);
            if (result.type !== "normal") {
                throw new Error("return callable");
            }
            error(() => {
                e.call(result.value, UNDEFINED, [], loc);
            }, crossError);
            restored(e, x);
            break;
        }
        case "B18": {
            const g = a.globalEnvironment;
            check(g.withBaseObject() === UNDEFINED, "identifier receiver");
            // TS-033B's literal descriptor matrix on the actual Script global.
            for (const flags of [
                "000:0:1",
                "001:1:0",
                "010:0:1",
                "011:1:0",
                "100:0:1",
                "101:1:0",
                "110:1:1",
                "111:1:0",
            ]) {
                const key = name + flags.slice(0, 3);
                a.defineScriptGlobal(key, {
                    value: first,
                    writable: flags[0] === "1",
                    enumerable: flags[1] === "1",
                    configurable: flags[2] === "1",
                });
                const can = g.canDeclareGlobalFunction(key),
                    restricted = g.hasRestrictedGlobalProperty(key);
                check(
                    can.type === "normal" && can.value === (flags[4] === "1"),
                    "function admission",
                );
                check(
                    restricted.type === "normal" && restricted.value === (flags[6] === "1"),
                    "restricted admission",
                );
                value(g.createGlobalVarBinding(key, context, loc), UNDEFINED);
                desc(
                    a.globalObject,
                    key,
                    first,
                    flags[0] === "1",
                    flags[1] === "1",
                    flags[2] === "1",
                );
                if (flags[4] === "1") {
                    value(g.createGlobalFunctionBinding(key, next, context, loc), UNDEFINED);
                    desc(a.globalObject, key, next, true, true, false);
                }
            }
            define(a.objectPrototype, name + "inherited", first);
            value(g.getBindingValue(name + "inherited", context, loc), first);
            value(g.setMutableBinding(name + "inherited", next, context, loc), UNDEFINED);
            desc(a.globalObject, name + "inherited", next, true, true, true);
            desc(a.objectPrototype, name + "inherited", first, true, true, true);
            seed(a, name + "deleted", first);
            const captured = resolveStrictGlobalBinding(g, name + "deleted", loc);
            if (captured.type === "throw") {
                throw new Error("capture");
            }
            a.globalObject.internalDelete(name + "deleted");
            guestError(getStrictGlobalBinding(captured.reference, context), "ReferenceError");
            guestError(putStrictGlobalBinding(captured.reference, next, context), "ReferenceError");
            value(g.createMutableBinding(name, loc, context.realm), UNDEFINED);
            guestError(g.getBindingValue(name, context, loc), "ReferenceError");
            guestError(g.createMutableBinding(name, loc, context.realm), "TypeError");
            value(g.initializeBinding(name, first, context, loc), UNDEFINED);
            error(() => {
                g.initializeBinding(name, next, context, loc);
            }, "binding already initialized: " + name);
            value(g.setMutableBinding(name, next, context, loc), UNDEFINED);
            value(g.getBindingValue(name, context, loc), next);
            guestError(
                g.setMutableBinding(name + "missing", first, context, loc),
                "ReferenceError",
            );
            value(g.createGlobalVarBinding(name + "var", context, loc), UNDEFINED);
            desc(a.globalObject, name + "var", UNDEFINED, true, true, false);
            value(g.createGlobalFunctionBinding(name + "fn", first, context, loc), UNDEFINED);
            desc(a.globalObject, name + "fn", first, true, true, false);
            guestError(g.setMutableBinding("undefined", first, context, loc), "TypeError");
            check(g.hasRestrictedGlobalProperty("undefined").type === "normal", "restricted");
            a.globalObject.preventExtensions();
            value(g.createGlobalVarBinding(name + "absent", context, loc), UNDEFINED);
            check(
                a.globalObject.getOwnProperty(name + "absent") === undefined,
                "nonextensible var",
            );
            guestError(
                g.createGlobalFunctionBinding(name + "absent", first, context, loc),
                "TypeError",
            );
            break;
        }
        default:
            throw new Error("unknown row");
    }
    check(output === "" && outputCalls === 0, "no output");
    console.log(id + " PASS");
}
for (const line of readFileSync(process.argv[2], "utf8").trim().split("\n")) {
    const fields = line.trim().split("|");
    check(
        fields.length === 3 &&
            (fields[1] === "seed" || fields[1] === "other") &&
            (fields[2] === "7" || fields[2] === "11"),
        "fixture",
    );
    row(fields[0], fields[1], Number(fields[2]));
}
