import { createScriptSession, drainScriptJobs } from "../src/script-execution.js";
import { check } from "./support/check.js";
import { define, fresh, own } from "./support/script-realm.js";
import { run } from "./support/script-runner.js";

function expect(source: string, expected: string): void {
    const result = run(source, fresh());
    if (result.type !== "normal" || result.value.kind !== "string") {
        throw new Error("evaluate: " + source);
    }
    check(
        result.value.value === expected,
        source + " expected " + expected + " got " + result.value.value,
    );
}

expect(
    `var tag = Object.getOwnPropertyDescriptor(Atomics, Symbol.toStringTag);
    var add = Object.getOwnPropertyDescriptor(Atomics, 'add');
    [Object.prototype.toString.call(Atomics), tag.writable, tag.enumerable, tag.configurable,
     add.writable, add.enumerable, add.configurable, add.value.name, add.value.length,
     Atomics.compareExchange.length, Atomics.notify.length, Atomics.pause.length,
     Atomics.pause({ valueOf() { throw 42; } }) === undefined].join(':')`,
    "[object Atomics]:false:false:true:true:false:true:add:3:4:3:0:true",
);
expect(
    `[1, 2, '4.9', 8, 3, NaN, Infinity, undefined].map(Atomics.isLockFree).join(',')`,
    "true,true,true,true,false,false,false,false",
);
expect(
    `var b = new SharedArrayBuffer(4), a = new Uint8Array(b, 1, 2);
    [Atomics.store(a, 1, 257.9), Atomics.add(a, 1, 255), Atomics.sub(a, 1, 1),
     Atomics.and(a, 1, 15), Atomics.or(a, 1, 32), Atomics.xor(a, 1, 3),
     Atomics.exchange(a, 1, 130), Atomics.load(a, 1), new Int8Array(b)].join(':')`,
    "257:1:0:255:15:47:44:130:0,0,-126,0",
);
expect(
    `var a = new Int8Array([-1]);
    [Atomics.compareExchange(a, 0, 255, 128), Atomics.compareExchange(a, 0, 1, 2),
     Atomics.add(a, 0, 2 ** 80), a[0], Atomics.store(a, 0, Infinity), a[0],
     Object.is(Atomics.store(a, 0, -0), 0)].join(':')`,
    "-1:-128:-128:-128:Infinity:0:true",
);
expect(
    `var a = new BigUint64Array(new SharedArrayBuffer(8));
    [Atomics.store(a, 0, -1n), Atomics.compareExchange(a, 0, -1n, 7n),
     Atomics.and(a, 0, 6n), Atomics.xor(a, 0, 2n), Atomics.or(a, 0, 1n),
     Atomics.sub(a, 0, 6n), Atomics.add(a, 0, 2n),
     Atomics.exchange(a, 0, '42'), Atomics.load(a, 0)].join(':')`,
    "-1:18446744073709551615:7:6:4:5:18446744073709551615:1:42",
);
expect(
    `var a = new Int16Array([0]), log = '';
    var old = Atomics.compareExchange(a,
        { valueOf() { log += 'i'; return 0; } },
        { valueOf() { log += 'e'; return 5; } },
        { valueOf() { log += 'r'; a[0] = 5; return 6; } });
    try {
        Atomics.compareExchange(a, 0,
            { valueOf() { throw 'X'; } }, { valueOf() { log += 'bad'; return 3; } });
    } catch (e) { log += e; }
    [log, old, a[0]].join(':')`,
    "ierX:5:6",
);
expect(
    `var out = [], bad = { valueOf() { throw 'coerced'; } };
    for (var ta of [{}, new Uint8ClampedArray(1), new Float16Array(1),
                    new Float32Array(1), new Float64Array(1), new Proxy(new Int8Array(1), {})]) {
        try { Atomics.load(ta, bad); } catch (e) { out.push(e.name); }
    }
    try { Atomics.store(new Uint16Array(1), -1, bad); } catch (e) { out.push(e.name); }
    try { Atomics.add(new Int32Array(1), 0, 1n); } catch (e) { out.push(e.name); }
    try { Atomics.add(new BigInt64Array(1), 0, 1); } catch (e) { out.push(e.name); }
    out.join(':')`,
    "TypeError:TypeError:TypeError:TypeError:TypeError:TypeError:RangeError:TypeError:TypeError",
);
expect(
    `var b = new ArrayBuffer(4, {maxByteLength: 8}), a = new Uint16Array(b), log = '';
    try { Atomics.load(a, { valueOf() { b.resize(8); return 2; } }); }
    catch (e) { log += e.name; }
    try { Atomics.store(a, 3, { valueOf() { b.resize(7); return 42; } }); }
    catch (e) { log += ':' + e.name; }
    var fixed = new Uint16Array(b, 0, 2);
    try { Atomics.add(fixed, 0, { valueOf() { b.resize(2); return 42; } }); }
    catch (e) { log += ':' + e.name; }
    try { Atomics.compareExchange(a, { valueOf() { b.transfer(); return 0; } },
        { valueOf() { log += 'E'; return 0; } }, { valueOf() { log += 'R'; return 2; } }); }
    catch (e) { log += ':' + e.name; }
    log`,
    "RangeError:RangeError:TypeErrorER:TypeError",
);
expect(
    `var b = new ArrayBuffer(4), a = new Int32Array(b.transferToImmutable()), log = '';
    var index = { valueOf() { log += 'i'; return 0; } };
    try { Atomics.exchange(a, index, 2); } catch (e) { log += e.name; }
    [Atomics.load(a, index), Atomics.notify(a, index), log].join(':')`,
    "0:0:TypeErrorii",
);
expect(
    `var a = new Int32Array(1), log = '';
    var index = { valueOf() { log += 'i'; a.buffer.transfer(); return 0; } };
    try { Atomics.waitAsync(a, index, 0); } catch (e) { log += e.name; }
    var count = Atomics.notify(a, index, { valueOf() { log += 'c'; return 1; } });
    log + ':' + count`,
    "TypeErroric:0",
);
expect(
    `var a = new Int32Array(new SharedArrayBuffer(4)), log = '';
    try { Atomics.wait(a, 0, { valueOf() { log += 'v'; return 1; } },
        { valueOf() { log += 't'; return 0; } }); } catch (e) { log += e.name; }
    try { Atomics.waitAsync(a, 0, 1, { valueOf() { throw 'X'; } }); } catch (e) { log += e; }
    var mismatch = Atomics.waitAsync(a, 0, 1, 12);
    var expired = Atomics.waitAsync(a, 0, 4294967296, -1);
    [log, Object.keys(mismatch), mismatch.async, mismatch.value,
     expired.async, expired.value, Atomics.notify(a, 0)].join(':')`,
    "vtTypeErrorX:async,value:false:not-equal:false:timed-out:0",
);

// A location is identified by its shared buffer and byte offset, even across
// Realms, element widths, and backing storage growth. Only notify wakes a waiter.
const waiting = fresh();
const notifying = fresh();
const session = createScriptSession();
const setup = run(
    `var b = new SharedArrayBuffer(16, {maxByteLength: 32}), a = new Int32Array(b, 4);
    var log = '', first = Atomics.waitAsync(a, 1, 0);
    first.value.then(v => log += 'a' + v);
    Atomics.waitAsync(new BigInt64Array(b), 1, 0n, NaN).value.then(v => log += 'b' + v);
    Atomics.waitAsync(a, 0, 0, Infinity).value.then(v => log += 'c' + v);
    b.grow(32);
    Atomics.store(a, 1, 99);
    first.async && first.value instanceof Promise`,
    waiting,
    session,
);
check(
    setup.type === "normal" && setup.value.kind === "boolean" && setup.value.value,
    "waitAsync Promise",
);
check(drainScriptJobs(session).completed === 0, "store and growth preserve pending waits");
define(notifying, "b", own(waiting, "b"));
const counts = run(
    `var a = new Int32Array(b);
    [Atomics.notify(a, 0), Atomics.notify(a, 2, -1), Atomics.notify(a, 2, 1.9),
     Atomics.notify(a, 1), Atomics.notify(a, 2, undefined), Atomics.notify(a, 2)].join(':')`,
    notifying,
    session,
);
check(
    counts.type === "normal" &&
        counts.value.kind === "string" &&
        counts.value.value === "0:0:1:1:1:0",
    "notify respects location, count, and queue exhaustion",
);
const before = own(waiting, "log");
check(before.kind === "string" && before.value === "", "wait reactions run at the checkpoint");
const drained = drainScriptJobs(session);
check(!drained.fatal && drained.failures.length === 0, "notification checkpoint");
const after = own(waiting, "log");
check(after.kind === "string" && after.value === "aokcokbok", "FIFO notification order");

const order = run(
    `var order = '';
    Atomics.waitAsync(a, 0, 0).value.then(() => order += 'w');
    Atomics.notify(a, 0);
    Promise.resolve().then(() => order += 'p');`,
    waiting,
    session,
);
check(order.type === "normal", "queue same-agent notification");
const checkpoint = drainScriptJobs(session);
check(!checkpoint.fatal && checkpoint.failures.length === 0, "same-agent checkpoint");
const reactions = own(waiting, "order");
check(
    reactions.kind === "string" && reactions.value === "wp",
    "notify queues reactions immediately",
);

const finite = run("Atomics.waitAsync(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1)", fresh());
check(
    finite.type === "throw" &&
        finite.origin.kind === "unsupported-operation" &&
        finite.origin.capabilityCode === "runtime.atomics-timeout",
    "pending finite waits require a timer",
);
console.log("Atomics passed");
