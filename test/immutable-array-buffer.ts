import { check } from "./support/check.js";
import { fresh } from "./support/script-realm.js";
import { run } from "./support/script-runner.js";
import { createScriptSession } from "../src/script-execution.js";

function expect(source: string, expected: string): void {
    const result = run(source, fresh());
    check(
        result.type === "normal" &&
            result.value.kind === "string" &&
            result.value.value === expected,
        source + " expected " + expected,
    );
}

expect(
    `class Custom extends ArrayBuffer {}
    var b = new Custom(4, { maxByteLength: 6 });
    Object.defineProperty(b, "constructor", { get() { throw "species read"; } });
    var view = new Uint8Array(b);
    view.set([6, 9, 2, 1]);
    var snapshot = b.sliceToImmutable(-3, -1);
    view[1] = 10;
    var moved = b.transferToImmutable(7);
    [b.detached, b.immutable, view.length, snapshot instanceof Custom, snapshot.immutable,
        new Uint8Array(snapshot).join(), moved.immutable, moved.resizable, moved.maxByteLength,
        new Uint8Array(moved).join(), moved.slice().immutable].join("|")`,
    "true|false|0|false|true|9,2|true|false|7|6,10,2,1,0,0,0|false",
);

expect(
    `var b = new ArrayBuffer(8, { maxByteLength: 12 });
    var out = "";
    var from = { valueOf() { out += "start"; b.resize(10); return -2; } };
    var to = { valueOf() { out += "end"; b.resize(4); return -3; } };
    try { b.sliceToImmutable(from, to); } catch (e) { out += e.name; }
    try { b.sliceToImmutable({ valueOf() { b.transfer(); return 0; } },
        { valueOf() { out += "end"; return 2; } }); } catch (e) { out += e.name; }
    out`,
    "startendRangeErrorendTypeError",
);

expect(
    `var b = new ArrayBuffer(2).transferToImmutable();
    var log = "";
    var n = { valueOf() { log += "N"; return 1; } };
    for (var method of ["transfer", "transferToFixedLength", "transferToImmutable", "resize"]) {
        try { b[method](n); } catch (e) { log += e.name; }
    }
    var source = new ArrayBuffer(2);
    source.constructor = { [Symbol.species]: function() { return b; } };
    try { source.slice(); } catch (e) { log += e.name; }
    log + ":" + b.detached + ":" + b.byteLength`,
    "NTypeErrorNTypeErrorNTypeErrorTypeErrorTypeError:false:2",
);

expect(
    `var b = new Uint8Array([7, 3]).buffer.transferToImmutable();
    var a = new Uint8Array(b), d = new DataView(b), hits = 0;
    var n = { valueOf() { hits++; return 0; } };
    var options = { get alphabet() { hits++; return "base64"; } };
    var failures = [];
    for (var change of [
        () => a.fill(n), () => a.set([1], n), () => a.copyWithin(n, n), () => a.reverse(),
        () => a.sort(() => hits++), () => a.setFromHex("ff"), () => a.setFromBase64("AAAA", options),
        () => d.setUint8(n, n), () => d.setBigInt64(n, n), () => { "use strict"; a[0] = n; }
    ]) {
        try { change(); } catch (e) { failures.push(e instanceof TypeError); }
    }
    [failures.length, failures.every(Boolean), hits, a.toHex(), d.getUint16(0),
        a.subarray(1).buffer === b, a.slice().buffer.immutable, a.toSorted().join()].join("|")`,
    "10|true|0|0703|1795|true|false|3,7",
);

expect(
    `var a = new Uint8Array(new Uint8Array([9]).buffer.transferToImmutable());
    var d = Object.getOwnPropertyDescriptor(a, "0");
    var hits = 0, n = { valueOf() { hits++; return 9; } };
    var receiver = Object.create(a);
    var results = [d.value, d.writable, d.enumerable, d.configurable,
        Reflect.defineProperty(a, "0", { value: 9, writable: false, configurable: false }),
        Reflect.defineProperty(a, "0", { value: 265 }),
        Reflect.defineProperty(a, "0", { value: n }),
        Reflect.defineProperty(a, "1", {}), Reflect.set(a, "0", n),
        Reflect.set(a, "-0", n), Reflect.set(a, "1", n, receiver), Reflect.set(a, "01", n),
        Reflect.deleteProperty(a, "0"), hits];
    Object.freeze(a);
    results.concat(Object.isFrozen(a)).join("|")`,
    "9|false|true|false|true|false|false|false|false|false|false|true|false|0|true",
);

expect(
    `var a = new Float64Array(new Float64Array([-0, NaN]).buffer.transferToImmutable());
    [Reflect.defineProperty(a, "0", {value: 0}), Reflect.defineProperty(a, "0", {value: -0}),
        Reflect.defineProperty(a, "1", {value: NaN}), Object.is(a[0], -0)].join(":")`,
    "false:true:true:true",
);

expect(
    `var a = new BigInt64Array([2n]);
    var out = "", target = new BigInt64Array(a.buffer.sliceToImmutable());
    function Frozen() { out += "C"; return target; }
    function callback() { out += "F"; return 9n; }
    a.constructor = { [Symbol.species]: Frozen };
    for (var create of [() => a.map(callback), () => a.filter(callback), () => a.slice(1),
                        () => BigInt64Array.from.call(Frozen, [1n], callback),
                        () => BigInt64Array.of.call(Frozen)]) {
        try { create(); } catch (e) { out += e.name; }
    }
    out + ":" + (a.subarray() === target) + ":" + target[0]`,
    "CTypeErrorFCTypeErrorCTypeErrorCTypeErrorCTypeError:true:2",
);

const realm = fresh();
run("var source = new Uint8Array([42]).buffer;", realm);
const limited = run(
    "source.transferToImmutable(1000000)",
    realm,
    createScriptSession({ maxSteps: 100, maxCalls: 16 }),
);
check(limited.type === "throw" && limited.origin.kind === "resource-limit", "transfer budget");
const first = run("new Uint8Array(source)[0]", realm);
check(
    first.type === "normal" && first.value.kind === "number" && first.value.value === 42,
    "failed transfer preserves source",
);
console.log("Immutable ArrayBuffer passed");
