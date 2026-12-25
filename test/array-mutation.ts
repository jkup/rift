import { check } from "./support/check.js";
import { num, obj } from "./support/values.js";
import { Realm } from "../src/realm.js";
import {
    GuestObject,
    normal,
    sameValue,
    type Value,
    type ValueCompletion,
    type OperationContext,
    type PropertyKey,
    type InternalBooleanCompletion,
} from "../src/runtime.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import type { Location } from "../src/syntax.js";

function data(
    object: GuestObject,
    key: string,
    value: number,
    writable = true,
    configurable = true,
): void {
    object.bootstrapDefine(key, { value: num(value), writable, configurable });
}
class Observed extends GuestObject {
    trace = "";
    internalHasProperty(
        key: PropertyKey,
        loc: Location,
        active?: OperationContext,
    ): InternalBooleanCompletion {
        this.trace += "has:" + key + ";";
        return super.internalHasProperty(key, loc, active);
    }
    internalGet(
        key: PropertyKey,
        receiver: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        this.trace += "get:" + key + ";";
        return super.internalGet(key, receiver, context, loc);
    }
    internalSet(
        key: PropertyKey,
        value: Value,
        receiver: Value,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        this.trace += "set:" + key + ";";
        return super.internalSet(key, value, receiver, context, loc);
    }
    internalDelete(
        key: PropertyKey,
        active?: OperationContext,
        site?: Location,
    ): InternalBooleanCompletion {
        this.trace += "delete:" + key + ";";
        return super.internalDelete(key, active, site);
    }
}
function fixture() {
    const realm = new Realm((_line: string) => {}, "script");
    const target = new Observed(realm.objectPrototype);
    realm.defineScriptGlobal("target", { value: obj(target), writable: true, configurable: true });
    return { realm, target };
}
function run(realm: Realm, text: string): ValueCompletion {
    const prepared = prepareBoundedScript({ id: "array-mutation", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare " + text);
    }
    return evaluateScript(createScriptSession(), prepared.record).completion;
}
function result(actual: ValueCompletion, expected: Value): void {
    check(actual.type === "normal" && sameValue(actual.value, expected), "result");
}
function error(actual: ValueCompletion): void {
    check(actual.type === "throw" && actual.diagnostic.name === "TypeError", "TypeError");
}
function own(target: GuestObject, key: string, expected: number): void {
    const descriptor = target.getOwnProperty(key);
    check(
        descriptor !== undefined &&
            descriptor.kind === "data" &&
            sameValue(descriptor.value, num(expected)),
        "own " + key,
    );
}
{
    const { realm, target } = fixture();
    data(target, "length", 1);
    result(run(realm, "[].push.call(target, 7, 11);"), num(3));
    check(target.trace === "get:length;set:1;set:2;set:length;", "push order");
    own(target, "1", 7);
    own(target, "2", 11);
    own(target, "length", 3);
    target.trace = "";
    result(run(realm, "[].pop.call(target);"), num(11));
    check(target.trace === "get:length;get:2;delete:2;set:length;", "pop order");
    check(target.getOwnProperty("2") === undefined, "pop deletes");
    own(target, "length", 2);
}
for (const method of ["push", "pop"]) {
    const { realm, target } = fixture();
    data(target, "length", 0, false);
    error(run(realm, "[]." + method + ".call(target);"));
    check(target.trace === "get:length;set:length;", "empty strict length write");
}
{
    const { realm, target } = fixture();
    data(target, "length", 0);
    data(target, "1", 99, false);
    error(run(realm, "[].push.call(target, 7, 11);"));
    own(target, "0", 7);
    own(target, "1", 99);
    own(target, "length", 0);
    check(target.trace === "get:length;set:0;set:1;", "partial push");
}
for (const method of ["push", "pop"]) {
    const { realm, target } = fixture();
    data(target, "length", 1, false);
    data(target, "0", 7);
    error(run(realm, "[]." + method + ".call(target, 11);"));
    own(target, "length", 1);
    if (method === "push") {
        own(target, "1", 11);
    } else {
        check(target.getOwnProperty("0") === undefined, "delete survives length failure");
    }
}
{
    const { realm, target } = fixture();
    data(target, "length", 1);
    data(target, "0", 7, true, false);
    error(run(realm, "[].pop.call(target);"));
    check(target.trace === "get:length;get:0;delete:0;", "failed delete stops length write");
    own(target, "0", 7);
    own(target, "length", 1);
}
{
    const { realm, target } = fixture();
    data(target, "length", 1);
    data(realm.objectPrototype, "0", 17);
    result(run(realm, "[].pop.call(target);"), num(17));
    own(realm.objectPrototype, "0", 17);
    own(target, "length", 0);
}
{
    const { realm, target } = fixture();
    data(target, "length", 9007199254740991);
    error(run(realm, "[].push.call(target, 7);"));
    check(target.trace === "get:length;", "safe length checked before writes");
}
for (const key of ["length", "0"]) {
    const { realm, target } = fixture();
    data(target, "length", 1);
    const getter = realm.createBuiltin(
        "get",
        0,
        (_receiver, _args, _context, _loc): ValueCompletion => {
            throw new Error("getter sentinel");
        },
    );
    target.bootstrapDefine(key, { get: obj(getter), configurable: true });
    let caught = false;
    try {
        run(realm, "[].pop.call(target);");
    } catch (failure) {
        caught = failure instanceof Error && failure.message === "getter sentinel";
    }
    check(caught, "getter failure propagated");
    check(
        target.trace === (key === "length" ? "get:length;" : "get:length;get:0;"),
        "getter failure stops mutation",
    );
}
{
    const { realm, target } = fixture();
    let reads = 0,
        writes = 0;
    const getter = realm.createBuiltin(
        "getLength",
        0,
        (_receiver, _args, _context, _loc): ValueCompletion => {
            reads++;
            return { type: "normal", value: num(0) };
        },
    );
    const setter = realm.createBuiltin(
        "setLength",
        1,
        (receiver, args, _context, _loc): ValueCompletion => {
            check(
                receiver.kind === "object" &&
                    receiver.object === target &&
                    sameValue(args[0], num(2)),
                "length setter receiver/value",
            );
            writes++;
            return { type: "normal", value: num(99) };
        },
    );
    target.bootstrapDefine("length", { get: obj(getter), set: obj(setter), configurable: true });
    result(run(realm, "[].push.call(target, 7, 11);"), num(2));
    check(reads === 1 && writes === 1, "one length get and set");
    own(target, "0", 7);
    own(target, "1", 11);
}
{
    let reachedPartialWrite = false;
    for (let steps = 1; steps < 80; steps++) {
        const trial = fixture();
        data(trial.target, "length", 0);
        const prepared = prepareBoundedScript(
            { id: "budget", text: "[].push.call(target, 1, 2, 3, 4, 5);" },
            trial.realm,
        );
        if (prepared.kind !== "ready") {
            throw new Error("budget prepare");
        }
        const outcome = evaluateScript(
            createScriptSession({ maxSteps: steps, maxCalls: 64 }),
            prepared.record,
        ).completion;
        if (
            outcome.type === "throw" &&
            trial.target.getOwnProperty("0") !== undefined &&
            trial.target.getOwnProperty("4") === undefined
        ) {
            own(trial.target, "length", 0);
            reachedPartialWrite = true;
            break;
        }
    }
    check(reachedPartialWrite, "push checks budget between writes");
}
for (const lower of [false, true]) {
    for (const upper of [false, true]) {
        const { realm, target } = fixture();
        data(target, "length", 3, false);
        if (lower) {
            data(target, "0", 7);
        }
        if (upper) {
            data(target, "2", 11);
        }
        result(run(realm, "[].reverse.call(target);"), obj(target));
        const reads =
            "get:length;has:0;" + (lower ? "get:0;" : "") + "has:2;" + (upper ? "get:2;" : "");
        let writes: "" | "delete:0;set:2;" | "set:0;delete:2;" | "set:0;set:2;";
        if (lower && upper) {
            writes = "set:0;set:2;";
        } else if (upper) {
            writes = "set:0;delete:2;";
        } else if (lower) {
            writes = "delete:0;set:2;";
        } else {
            writes = "";
        }
        check(target.trace === reads + writes, "reverse presence order");
        if (upper) {
            own(target, "0", 11);
        } else {
            check(target.getOwnProperty("0") === undefined, "reverse lower hole");
        }
        if (lower) {
            own(target, "2", 7);
        } else {
            check(target.getOwnProperty("2") === undefined, "reverse upper hole");
        }
        own(target, "length", 3);
    }
}
{
    const { realm, target } = fixture();
    data(target, "length", 2);
    data(realm.objectPrototype, "0", 7);
    data(target, "1", 11);
    result(run(realm, "[].reverse.call(target);"), obj(target));
    own(target, "0", 11);
    own(target, "1", 7);
    own(realm.objectPrototype, "0", 7);
}
{
    const { realm, target } = fixture();
    data(target, "length", 2);
    const getter = realm.createBuiltin(
        "getLower",
        0,
        (receiver, _args, _context, _loc): ValueCompletion => {
            check(
                receiver.kind === "object" && receiver.object === target,
                "reverse getter receiver",
            );
            data(target, "1", 11);
            data(target, "length", 0);
            return { type: "normal", value: num(7) };
        },
    );
    const setter = realm.createBuiltin(
        "setLower",
        1,
        (receiver, args, _context, _loc): ValueCompletion => {
            check(
                receiver.kind === "object" &&
                    receiver.object === target &&
                    sameValue(args[0], num(11)),
                "reverse setter receiver/value",
            );
            return { type: "normal", value: num(99) };
        },
    );
    target.bootstrapDefine("0", { get: obj(getter), set: obj(setter), configurable: true });
    result(run(realm, "[].reverse.call(target);"), obj(target));
    check(
        target.trace === "get:length;has:0;get:0;has:1;get:1;set:0;set:1;",
        "reverse reads lower before checking upper",
    );
    own(target, "1", 7);
    own(target, "length", 0);
}
for (const failure of [
    "lower-write",
    "upper-write",
    "upper-delete",
    "lower-delete",
    "missing-upper-write",
]) {
    const { realm, target } = fixture();
    data(target, "length", 2);
    if (failure !== "upper-delete") {
        data(target, "0", 7, failure !== "lower-write", failure !== "lower-delete");
    }
    if (failure === "lower-write" || failure === "upper-write" || failure === "upper-delete") {
        data(target, "1", 11, failure !== "upper-write", failure !== "upper-delete");
    }
    if (failure === "missing-upper-write") {
        target.preventExtensions();
    }
    error(run(realm, "[].reverse.call(target);"));
    if (failure === "upper-write") {
        own(target, "0", 11);
        own(target, "1", 11);
    } else if (failure === "upper-delete") {
        own(target, "0", 11);
        own(target, "1", 11);
    } else if (failure === "missing-upper-write") {
        check(
            target.getOwnProperty("0") === undefined && target.getOwnProperty("1") === undefined,
            "reverse deletion survives failed write",
        );
    } else {
        own(target, "0", 7);
    }
    own(target, "length", 2);
    if (failure === "lower-write") {
        check(!target.trace.includes("set:1;"), "failed lower write stops upper write");
    }
    if (failure === "lower-delete") {
        check(!target.trace.includes("set:1;"), "failed lower delete stops upper write");
    }
}
for (const key of ["length", "0", "1"]) {
    const { realm, target } = fixture();
    data(target, "length", 2);
    data(target, "0", 7);
    data(target, "1", 11);
    const getter = realm.createBuiltin(
        "throwingGet",
        0,
        (_receiver, _args, _context, _loc): ValueCompletion => {
            throw new Error("reverse getter sentinel");
        },
    );
    target.bootstrapDefine(key, { get: obj(getter), configurable: true });
    let caught = false;
    try {
        run(realm, "[].reverse.call(target);");
    } catch (failure) {
        caught = failure instanceof Error && failure.message === "reverse getter sentinel";
    }
    check(
        caught && !target.trace.includes("set:") && !target.trace.includes("delete:"),
        "reverse getter failure stops mutation",
    );
}
{
    let interrupted = false;
    for (let steps = 1; steps < 80; steps++) {
        const { realm, target } = fixture();
        data(target, "length", 6);
        data(target, "0", 7);
        data(target, "5", 11);
        data(target, "1", 17);
        const prepared = prepareBoundedScript(
            { id: "reverse-budget", text: "[].reverse.call(target);" },
            realm,
        );
        if (prepared.kind !== "ready") {
            throw new Error("reverse budget prepare");
        }
        const outcome = evaluateScript(
            createScriptSession({ maxSteps: steps, maxCalls: 64 }),
            prepared.record,
        ).completion;
        if (
            outcome.type === "throw" &&
            target.trace.includes("set:5;") &&
            !target.trace.includes("has:1;")
        ) {
            check(outcome.origin.kind === "resource-limit", "reverse budget classification");
            own(target, "0", 11);
            own(target, "5", 7);
            own(target, "1", 17);
            interrupted = true;
            break;
        }
    }
    check(interrupted, "reverse checks budget between pairs");
}
{
    const { realm, target } = fixture();
    data(target, "length", 3);
    data(target, "0", 11);
    data(target, "2", 17);
    result(run(realm, "[].shift.call(target);"), num(11));
    check(
        target.trace === "get:length;get:0;has:1;delete:0;has:2;get:2;set:1;delete:2;set:length;",
        "shift hole movement order",
    );
    own(target, "1", 17);
    own(target, "length", 2);
    check(
        target.getOwnProperty("0") === undefined && target.getOwnProperty("2") === undefined,
        "shift preserves holes and deletes last",
    );
}
{
    const { realm, target } = fixture();
    data(target, "length", 3);
    data(target, "0", 11);
    data(target, "2", 17);
    result(run(realm, "[].unshift.call(target,7,9);"), num(5));
    check(
        target.trace ===
            "get:length;has:2;get:2;set:4;has:1;delete:3;has:0;get:0;set:2;set:0;set:1;set:length;",
        "unshift backwards movement then argument order",
    );
    own(target, "0", 7);
    own(target, "1", 9);
    own(target, "2", 11);
    own(target, "4", 17);
    own(target, "length", 5);
    check(target.getOwnProperty("3") === undefined, "unshift preserves holes");
}
for (const method of ["shift", "unshift"]) {
    const { realm, target } = fixture();
    data(target, "length", 0, false);
    error(run(realm, "[]." + method + ".call(target);"));
    check(
        target.trace === "get:length;set:length;",
        "empty front mutation still writes length strictly",
    );
}
{
    const { realm, target } = fixture();
    data(target, "length", 3);
    data(realm.objectPrototype, "1", 13);
    result(run(realm, "[].shift.call(target);"), { kind: "undefined" });
    own(target, "0", 13);
    own(realm.objectPrototype, "1", 13);
    check(
        target.getOwnProperty("1") === undefined,
        "shift deletes own destination without deleting inherited source",
    );
}
{
    const { realm, target } = fixture();
    data(target, "length", 2);
    data(realm.objectPrototype, "1", 13);
    result(run(realm, "[].unshift.call(target,7);"), num(3));
    own(target, "2", 13);
    own(target, "0", 7);
    own(realm.objectPrototype, "1", 13);
    check(
        target.getOwnProperty("1") === undefined,
        "unshift missing source deletes destination own property only",
    );
}
{
    const { realm, target } = fixture();
    data(target, "length", 3);
    data(target, "0", 1);
    data(target, "1", 2, false);
    data(target, "2", 3);
    error(run(realm, "[].shift.call(target);"));
    own(target, "0", 2);
    own(target, "1", 2);
    own(target, "2", 3);
    own(target, "length", 3);
    check(
        target.trace === "get:length;get:0;has:1;get:1;set:0;has:2;get:2;set:1;",
        "shift keeps writes before failure",
    );
}
{
    const { realm, target } = fixture();
    data(target, "length", 2);
    data(target, "0", 1);
    data(target, "1", 2, false);
    error(run(realm, "[].unshift.call(target,7);"));
    own(target, "0", 1);
    own(target, "1", 2);
    own(target, "2", 2);
    own(target, "length", 2);
    check(
        target.trace === "get:length;has:1;get:1;set:2;has:0;get:0;set:1;",
        "unshift preserves earlier backward move",
    );
}
for (const method of ["shift", "unshift"]) {
    const { realm, target } = fixture();
    data(target, "length", 2);
    data(target, method === "shift" ? "0" : "2", 9, true, false);
    error(run(realm, "[]." + method + ".call(target,7);"));
    check(
        target.trace ===
            (method === "shift"
                ? "get:length;get:0;has:1;delete:0;"
                : "get:length;has:1;delete:2;"),
        "hole deletion failure stops mutation",
    );
    own(target, "length", 2);
}
for (const method of ["shift", "unshift"]) {
    const { realm, target } = fixture();
    data(target, "length", 1, false);
    data(target, "0", 5);
    error(run(realm, "[]." + method + ".call(target,7);"));
    own(target, "length", 1);
    if (method === "shift") {
        check(target.getOwnProperty("0") === undefined, "shift deletion survives length failure");
    } else {
        own(target, "0", 7);
        own(target, "1", 5);
    }
    check(target.trace.endsWith("set:length;"), "length write is last");
}
{
    const { realm, target } = fixture();
    data(target, "length", 9007199254740991);
    error(run(realm, "[].unshift.call(target,1);"));
    check(target.trace === "get:length;", "unshift safe length overflow precedes movement");
    target.trace = "";
    result(run(realm, "[].unshift.call(target);"), num(9007199254740991));
    check(target.trace === "get:length;set:length;", "zero arguments skip moving huge array-like");
}
{
    const { realm, target } = fixture();
    data(target, "length", 3);
    data(target, "0", 7);
    data(target, "1", 11);
    target.bootstrapDefine("2", {
        get: obj(
            realm.createBuiltin("last", 0, (receiver, _args, _context, _loc): ValueCompletion => {
                check(
                    receiver.kind === "object" && receiver.object === target,
                    "shift getter receiver",
                );
                data(target, "length", 0);
                return normal(num(17));
            }),
        ),
        configurable: true,
    });
    result(run(realm, "[].shift.call(target);"), num(7));
    own(target, "0", 11);
    own(target, "1", 17);
    own(target, "length", 2);
}
for (const method of ["shift", "unshift"]) {
    let interrupted = false,
        completed = false;
    for (let steps = 1; steps < 40; steps++) {
        const { realm, target } = fixture();
        data(target, "length", 4);
        for (let i = 0; i < 4; i++) {
            data(target, String(i), i + 10);
        }
        const prepared = prepareBoundedScript(
            { id: "front-budget", text: "[]." + method + ".call(target,7);" },
            realm,
        );
        if (prepared.kind !== "ready") {
            throw new Error("front budget prepare");
        }
        const completion = evaluateScript(
            createScriptSession({ maxSteps: steps, maxCalls: 64 }),
            prepared.record,
        ).completion;
        if (completion.type === "throw") {
            check(completion.origin.kind === "resource-limit", "front mutation budget");
            if (
                target.trace.includes(method === "shift" ? "set:0;" : "set:4;") &&
                !target.trace.includes("set:length;")
            ) {
                own(target, "length", 4);
                interrupted = true;
            }
        } else {
            completed = true;
        }
    }
    check(interrupted && completed, "front mutation partial progress budget boundary");
}
{
    const { realm, target } = fixture();
    data(target, "length", 4);
    data(target, "0", 10);
    data(target, "2", 30);
    data(target, "3", 40);
    const deleted = run(realm, "[].splice.call(target,0,2,7);");
    check(deleted.type === "normal" && deleted.value.kind === "object", "splice result");
    if (deleted.type !== "normal" || deleted.value.kind !== "object") {
        throw new Error("splice array");
    }
    own(deleted.value.object, "length", 2);
    own(deleted.value.object, "0", 10);
    check(deleted.value.object.getOwnProperty("1") === undefined, "deleted hole preserved");
    check(
        target.trace ===
            "get:length;has:0;get:0;has:1;has:2;get:2;set:1;has:3;get:3;set:2;delete:3;set:0;set:length;",
        "splice read and forward move order",
    );
    own(target, "0", 7);
    own(target, "1", 30);
    own(target, "2", 40);
    own(target, "length", 3);
}
{
    const { realm, target } = fixture();
    data(target, "length", 3);
    data(target, "0", 10);
    data(target, "2", 30);
    run(realm, "[].splice.call(target,0,1,7,8);");
    check(
        target.trace ===
            "get:length;has:0;get:0;has:2;get:2;set:3;has:1;delete:2;set:0;set:1;set:length;",
        "splice backward move and hole deletion",
    );
    own(target, "0", 7);
    own(target, "1", 8);
    own(target, "3", 30);
    own(target, "length", 4);
    check(target.getOwnProperty("2") === undefined, "shifted hole");
}
for (const source of ["[].splice.call(target,0,1);", "[].splice.call(target,0,0,7);"]) {
    const { realm, target } = fixture();
    data(target, "length", 3);
    data(target, "0", 10);
    data(target, "1", 20, false);
    data(target, "2", 30);
    error(run(realm, source));
    own(target, "length", 3);
    own(target, "1", 20);
    if (source.includes("0,1")) {
        own(target, "0", 20);
    } else {
        own(target, "3", 30);
        own(target, "2", 20);
    }
    check(!target.trace.includes("set:length"), "splice keeps earlier writes on movement failure");
}
{
    const { realm, target } = fixture();
    data(target, "length", 2);
    data(target, "1", 20, true, false);
    error(run(realm, "[].splice.call(target,0,2);"));
    check(target.trace === "get:length;has:0;has:1;get:1;delete:1;", "trailing deletion failure");
}
for (const args of ["", "0,0,7"]) {
    const { realm, target } = fixture();
    data(target, "length", 0, false);
    error(run(realm, "[].splice.call(target" + (args === "" ? "" : "," + args) + ");"));
    if (args !== "") {
        own(target, "0", 7);
    }
    own(target, "length", 0);
    check(target.trace.endsWith("set:length;"), "strict final length even on no-op");
}
{
    const { realm, target } = fixture();
    data(target, "length", 9007199254740991);
    error(run(realm, "[].splice.call(target,0,0,7);"));
    check(target.trace === "get:length;", "safe integer overflow before traversal");
    const large = run(realm, "[].splice.call(target,0,4294967296);");
    check(
        large.type === "throw" && large.diagnostic.name === "RangeError",
        "deleted array length limit",
    );
    target.trace = "";
    result(run(realm, "[].splice.call(target,9007199254740990,1,7).length;"), num(1));
    own(target, "9007199254740990", 7);
    own(target, "length", 9007199254740991);
}
{
    const { realm, target } = fixture();
    data(target, "length", 2);
    data(realm.objectPrototype, "1", 13);
    const completion = run(realm, "[].splice.call(target,0,2);");
    check(
        completion.type === "normal" && completion.value.kind === "object",
        "inherited deletion result",
    );
    if (completion.type !== "normal" || completion.value.kind !== "object") {
        throw new Error("inherited result");
    }
    own(completion.value.object, "1", 13);
    check(completion.value.object.getOwnProperty("0") === undefined, "inherited holes");
    own(realm.objectPrototype, "1", 13);
    own(target, "length", 0);
}
{
    const { realm } = fixture();
    const completion = run(
        realm,
        `
        let trace = "";
        let source = [null, , undefined, 4];
        let proxy = new Proxy(source, {
            get(target, key) { trace += "get " + key + ";"; return target[key]; },
            has(target, key) { trace += "has " + key + ";"; return key in target; },
            set(target, key, value) {
                trace += "set " + key + "=" + value + ";";
                target[key] = value;
                return true;
            },
            deleteProperty(target, key) {
                trace += "delete " + key + ";";
                return delete target[key];
            }
        });
        Array.prototype.copyWithin.call(proxy, 1, 0, 3);
        trace;
        `,
    );
    result(completion, {
        kind: "string",
        value: "get length;has 2;get 2;set 3=undefined;has 1;delete 2;has 0;get 0;set 1=null;",
    });
}
{
    const { realm } = fixture();
    const completion = run(
        realm,
        `
        let input = [null, , 3, 4];
        let trace = "";
        let removed = {
            set length(n) {
                trace += "length " + n + ":" + this[0] + ":" + (1 in this) + ";";
                input[2] = 9;
            }
        };
        input.constructor = {
            [Symbol.species]: function(n) { trace += "species " + n + ";"; return removed; }
        };
        let start = { valueOf() { trace += "start;"; return -4; } };
        let count = { valueOf() { trace += "count;"; return 2; } };
        let deleted = input.splice(start, count, 7);
        trace + (deleted === removed) + ":" + input.join();
        `,
    );
    result(completion, {
        kind: "string",
        value: "start;count;species 2;length 2:null:false;true:7,9,4",
    });
}
{
    const { realm } = fixture();
    const completion = run(
        realm,
        `
        let input = [1, 2, 3];
        let marker = {};
        let removed = { set length(n) { throw marker; } };
        input.constructor = { [Symbol.species]: function() { return removed; } };
        let caught;
        try { input.splice(0, 1); } catch (e) { caught = e; }
        caught === marker && removed[0] === 1 && input.join() === "1,2,3";
        `,
    );
    result(completion, { kind: "boolean", value: true });
}
for (const args of ["0,1", "0,0,7", "0,4"]) {
    let interrupted = false,
        completed = false;
    for (let steps = 1; steps < 60; steps++) {
        const { realm, target } = fixture();
        data(target, "length", 4);
        for (let i = 0; i < 4; i++) {
            data(target, String(i), i + 10);
        }
        const prepared = prepareBoundedScript(
            { id: "splice-budget", text: "[].splice.call(target," + args + ");" },
            realm,
        );
        if (prepared.kind !== "ready") {
            throw new Error("splice budget prepare");
        }
        const completion = evaluateScript(
            createScriptSession({ maxSteps: steps, maxCalls: 64 }),
            prepared.record,
        ).completion;
        if (completion.type === "throw") {
            check(completion.origin.kind === "resource-limit", "splice budget origin");
            if (
                (target.trace.includes("set:") || target.trace.includes("delete:")) &&
                !target.trace.includes("set:length;")
            ) {
                interrupted = true;
            }
        } else {
            completed = true;
        }
    }
    check(interrupted && completed, "splice bounded partial progress");
}
console.log("array mutation passed");
