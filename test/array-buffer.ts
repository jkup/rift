import { check } from "./support/check.js";
import { define, fresh, own } from "./support/script-realm.js";
import { Realm } from "../src/realm.js";
import { GuestArrayBuffer } from "../src/binary-buffer.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function evaluate(text: string, realm: Realm = fresh()): string {
    const prepared = prepareBoundedScript({ id: "array-buffer", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare: " + text);
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    if (result.type !== "normal" || result.value.kind !== "string") {
        throw new Error("evaluation: " + text);
    }
    return result.value.value;
}
const cases: { source: string; expected: string }[] = [
    {
        source: `var b=new ArrayBuffer(4); [b.byteLength,b.maxByteLength,b.resizable,b.detached,
            Object.prototype.toString.call(b), Reflect.ownKeys(b).length,
            ArrayBuffer.name,ArrayBuffer.length,ArrayBuffer[Symbol.species]===ArrayBuffer].join('|')`,
        expected: "4|4|false|false|[object ArrayBuffer]|0|ArrayBuffer|1|true",
    },
    {
        source: `var p=Object.getOwnPropertyDescriptor(ArrayBuffer,'prototype');
            var d=Object.getOwnPropertyDescriptor(ArrayBuffer.prototype,'byteLength');
            [p.writable,p.enumerable,p.configurable,d.set,d.enumerable,d.configurable,
                d.get.name,d.get.length].join('|')`,
        expected: "false|false|false||false|true|get byteLength|0",
    },
    {
        source: `var out=''; for (var n of [undefined,NaN,-0,0.9,2.9,null,true,'3']) {
            out+=new ArrayBuffer(n).byteLength+',';
        } out`,
        expected: "0,0,0,0,2,0,1,3,",
    },
    {
        source: `var out=''; for(var n of [-1,Infinity,9007199254740992,1n,Symbol()]) {
            try { new ArrayBuffer(n); } catch(e) { out+=e.name+','; }
        } try { ArrayBuffer(1); } catch(e) { out+=e.name; } out`,
        expected: "RangeError,RangeError,RangeError,TypeError,TypeError,TypeError",
    },
    {
        source: `var order=''; var size={valueOf(){order+='L';return 2;}};
            var options={get maxByteLength(){order+='M';return {valueOf(){order+='C';return 4;}};}};
            var target=(function(){}).bind(null);
            Object.defineProperty(target,'prototype',{get(){order+='P';return null;}});
            var b=Reflect.construct(ArrayBuffer,[size,options],target);
            order+':'+b.byteLength+':'+b.maxByteLength+':'+(Object.getPrototypeOf(b)===ArrayBuffer.prototype)`,
        expected: "LMCP:2:4:true",
    },
    {
        source: `var order=''; var target=(function(){}).bind(null);
            Object.defineProperty(target,'prototype',{get(){order+='P';throw 7;}});
            try { Reflect.construct(ArrayBuffer,[3,{maxByteLength:2}],target); }
            catch(e){order+=e.name;} order`,
        expected: "RangeError",
    },
    {
        source: `class B extends ArrayBuffer {} var b=new B(2,{maxByteLength:8}); b.resize(5);
            [b instanceof B,b.byteLength,b.maxByteLength,b.resizable,b.slice(1,3) instanceof B].join(':')`,
        expected: "true:5:8:true:true",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8}); var c=b.transfer(6);
            [b.byteLength,b.maxByteLength,b.detached,b.resizable,c.byteLength,c.maxByteLength,
                c.resizable,c.detached].join(':')`,
        expected: "0:0:true:true:6:8:true:false",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8}); b.constructor={get [Symbol.species](){throw 7;}};
            var c=b.transferToFixedLength(9); [b.detached,c.byteLength,c.maxByteLength,c.resizable].join(':')`,
        expected: "true:9:9:false",
    },
    {
        source: `var b=new ArrayBuffer(2,{maxByteLength:4}); b.transfer(); var out='';
            try { b.resize({valueOf(){out+='R';return 1;}}); }catch(e){out+=e.name;}
            try { b.transfer({valueOf(){out+='T';return 1;}}); }catch(e){out+=e.name;} out`,
        expected: "RTypeErrorTTypeError",
    },
    {
        source: `var b=new ArrayBuffer(2); var out='';
            try { b.resize({valueOf(){out+='wrong';return 1;}}); }catch(e){out+=e.name;}
            b.transfer(); try { b.slice({valueOf(){out+='wrong';return 1;}}); }catch(e){out+=e.name;} out`,
        expected: "TypeErrorTypeError",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8});
            b.constructor={[Symbol.species]:function(n){b.resize(1);return new ArrayBuffer(n);}};
            var c=b.slice(2,4); c.byteLength+':'+b.byteLength`,
        expected: "2:1",
    },
    {
        source: `var b=new ArrayBuffer(4); var out='';
            for(var f of [function(){return b;},function(){return {};},function(){return new ArrayBuffer(1);},
                function(){var c=new ArrayBuffer(4);c.transfer();return c;}]) {
                b.constructor={[Symbol.species]:f};try { b.slice(); }catch(e){out+=e.name+',';}
            } out`,
        expected: "TypeError,TypeError,TypeError,TypeError,",
    },
    {
        source: `var b=new ArrayBuffer(3); var order=''; b.constructor={get [Symbol.species](){order+='S';return function(n){order+='C';b.transfer();return new ArrayBuffer(n);};}};
            try { b.slice({valueOf(){order+='A';return 0;}},{valueOf(){order+='Z';return 2;}}); }
            catch(e){order+=e.name;} order`,
        expected: "AZSCTypeError",
    },
    {
        source: `var b = new SharedArrayBuffer(3);
            [b.byteLength, b.maxByteLength, b.growable, b instanceof ArrayBuffer,
                SharedArrayBuffer[Symbol.species] === SharedArrayBuffer,
                Object.prototype.toString.call(b), typeof b.transfer,
                typeof SharedArrayBuffer.isView].join('|')`,
        expected: "3|3|false|false|true|[object SharedArrayBuffer]|undefined|undefined",
    },
    {
        source: `var order = '', target = (function(){}).bind(null);
            Object.defineProperty(target, 'prototype', {get(){order += 'P';return null;}});
            var size = {valueOf(){order += 'L';return 3;}};
            var options = {get maxByteLength(){order += 'M';return 2;}};
            try { Reflect.construct(SharedArrayBuffer, [size, options], target); }
            catch (e) { order += e.name; }
            try { SharedArrayBuffer(size); } catch (e) { order += e.name; }
            order`,
        expected: "LMRangeErrorTypeError",
    },
    {
        source: `var b = new SharedArrayBuffer(3, {maxByteLength: 8});
            var all = new Uint16Array(b), first = new Uint8Array(b, 0, 2);
            var view = new DataView(b, 1), fixed = new DataView(b, 1, 1);
            view.setUint8(0, 12);
            var out = [all.length, first[1], b.growable, b.maxByteLength];
            b.grow(6);
            all[1] = 258;
            out.concat([all.length, first.length, view.byteLength, fixed.byteLength,
                view.getUint16(1, true), view.getUint8(4), view.getUint8(0),
                ArrayBuffer.isView(view), view.buffer === all.buffer]).join(':')`,
        expected: "1:12:true:8:3:2:5:1:258:0:12:true:true",
    },
    {
        source: `var b = new SharedArrayBuffer(1, {maxByteLength: 4}), out = '';
            try { b.grow({valueOf(){b.grow(3);return 2;}}); } catch(e) { out += e.name; }
            try { b.grow(5); } catch(e) { out += e.name; }
            out + ':' + b.grow(3) + ':' + b.byteLength`,
        expected: "RangeErrorRangeError:undefined:3",
    },
    {
        source: `var a = new ArrayBuffer(1, {maxByteLength: 4});
            var b = new SharedArrayBuffer(1, {maxByteLength: 4}), out = '';
            var n = {valueOf(){out += 'wrong';return 2;}};
            for (var f of [() => a.transfer.call(b, n), () => a.resize.call(b, n),
                    () => a.slice.call(b, n), () => b.slice.call(a, n),
                    () => b.grow.call(a, n), () => new SharedArrayBuffer(1).grow(n)]) {
                try { f(); } catch(e) { out += e.name + ','; }
            }
            out + b.byteLength`,
        expected: "TypeError,TypeError,TypeError,TypeError,TypeError,TypeError,1",
    },
    {
        source: `class B extends SharedArrayBuffer {}
            var b = new B(3, {maxByteLength: 5}), bytes = new Uint8Array(b);
            bytes.set([1,2,3]);
            var c = b.slice({valueOf(){b.grow(5);bytes[1] = 7;return -2;}});
            bytes[1] = 9;
            [c instanceof B, c.growable, c.byteLength, new Uint8Array(c).join(',')].join(':')`,
        expected: "true:false:2:7,3",
    },
    {
        source: `var b = new SharedArrayBuffer(2), a = new ArrayBuffer(2), out = '';
            for (var other of [a, b, new SharedArrayBuffer(1)]) {
                b.constructor = {[Symbol.species]: function(){return other;}};
                try { b.slice(); } catch (e) { out += e.name; }
            }
            a.constructor = {[Symbol.species]: SharedArrayBuffer};
            try { a.slice(); } catch (e) { out += e.name; }
            out`,
        expected: "TypeErrorTypeErrorTypeErrorTypeError",
    },
    {
        source: `var b = new SharedArrayBuffer(1, {maxByteLength: 3});
            var fixed = new Uint8Array(b, 0, 1), tracking = new Uint8Array(b);
            var out = [Reflect.preventExtensions(fixed), Reflect.preventExtensions(tracking)];
            b.grow(3);
            out.concat([fixed.length, tracking.length]).join(':')`,
        expected: "true:false:1:3",
    },
];
for (const entry of cases) {
    check(evaluate(entry.source) === entry.expected, entry.source + " expected " + entry.expected);
}

const owner = fresh();
const caller = fresh();
evaluate(`var Target = function(){}; Target.prototype = null; ''`, owner);
define(caller, "ForeignTarget", own(owner, "Target"));
define(caller, "ForeignBuffer", own(owner, "SharedArrayBuffer"));
const foreign = evaluate(
    `var b = Reflect.construct(SharedArrayBuffer, [2], ForeignTarget);
        b.constructor = undefined;
        var c = b.slice();
        [Object.getPrototypeOf(b) === ForeignBuffer.prototype,
         Object.getPrototypeOf(c) === ForeignBuffer.prototype].join(':')`,
    caller,
);
check(foreign === "true:true", "shared buffer prototype and slice Realm");

const realm = fresh();
evaluate("var bytes=new ArrayBuffer(4,{maxByteLength:8}); ''", realm);
function buffer(name: string): GuestArrayBuffer {
    const descriptor = realm.globalObject.getOwnProperty(name);
    if (
        descriptor === undefined ||
        descriptor.kind !== "data" ||
        descriptor.value.kind !== "object" ||
        !(descriptor.value.object instanceof GuestArrayBuffer)
    ) {
        throw new Error("missing guest buffer");
    }
    return descriptor.value.object;
}
const source = buffer("bytes");
source.bytes[0] = 17;
source.bytes[1] = 34;
source.bytes[2] = 51;
source.bytes[3] = 68;
evaluate(
    "bytes.resize(2); bytes.resize(5); var sliced=bytes.slice(1); var moved=bytes.transfer(6); ''",
    realm,
);
const sliced = buffer("sliced"),
    moved = buffer("moved");
check(source.detached && source.byteLength === 0, "transfer detaches source");
check(
    sliced.bytes[0] === 34 && sliced.bytes[1] === 0 && sliced.byteLength === 4,
    "slice copies shrunk storage",
);
check(
    moved.bytes[0] === 17 && moved.bytes[1] === 34 && moved.bytes[2] === 0 && moved.bytes[5] === 0,
    "growth clears discarded bytes",
);
const limited = prepareBoundedScript(
    { id: "buffer-budget", text: "new ArrayBuffer(1000000);" },
    fresh(),
);
if (limited.kind !== "ready") {
    throw new Error("buffer budget preparation");
}
const stopped = evaluateScript(
    createScriptSession({ maxSteps: 100, maxCalls: 16 }),
    limited.record,
).completion;
check(
    stopped.type === "throw" && stopped.origin.kind === "resource-limit",
    "allocation respects budget",
);
evaluate("var shared = new SharedArrayBuffer(1, {maxByteLength: 1000000}); ''", realm);
const grow = prepareBoundedScript({ id: "grow-budget", text: "shared.grow(1000000);" }, realm);
if (grow.kind !== "ready") {
    throw new Error("growth budget preparation");
}
const failedGrow = evaluateScript(
    createScriptSession({ maxSteps: 100, maxCalls: 16 }),
    grow.record,
).completion;
check(
    failedGrow.type === "throw" && failedGrow.origin.kind === "resource-limit",
    "growth respects budget",
);
check(buffer("shared").byteLength === 1, "failed growth leaves the byte length unchanged");
console.log("ArrayBuffer passed");
