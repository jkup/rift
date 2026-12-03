import { Realm } from "../src/realm.js";
import { GuestArrayBuffer } from "../src/binary-buffer.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
function fresh(): Realm {
    return new Realm((_line: string) => {}, "script");
}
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
];
for (const entry of cases) {
    check(evaluate(entry.source) === entry.expected, entry.source + " expected " + entry.expected);
}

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
console.log("ArrayBuffer passed");
