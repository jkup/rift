import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function run(text: string, realm: Realm = new Realm((_line: string) => {}, "script")): string {
    const prepared = prepareBoundedScript({ id: "typed-array", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare: " + text);
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    if (result.type !== "normal" || result.value.kind !== "string") {
        throw new Error("evaluate: " + text);
    }
    return result.value.value;
}
const cases: { source: string; expected: string }[] = [
    {
        source: `var out='';for(var C of [Int8Array,Uint8Array,Uint8ClampedArray,Int16Array,Uint16Array,Int32Array,Uint32Array,Float16Array,Float32Array,Float64Array]) {
            var a=new C([-1,257]);out+=a[0]+','+a[1]+','+a.BYTES_PER_ELEMENT+';';}out`,
        expected:
            "-1,1,1;255,1,1;0,255,1;-1,257,2;65535,257,2;-1,257,4;4294967295,257,4;-1,257,2;-1,257,4;-1,257,8;",
    },
    {
        source: `var a=new Uint8ClampedArray([NaN,-1,0.5,1.5,2.5,254.5,255.5,Infinity]);Array.prototype.join.call(a,':')`,
        expected: "0:0:0:2:2:254:255:255",
    },
    {
        source: `var a=new BigInt64Array([-1n,9223372036854775808n]),b=new BigUint64Array(a);[a[0],a[1],b[0],b[1],b.BYTES_PER_ELEMENT].join(':')`,
        expected: "-1:-9223372036854775808:18446744073709551615:9223372036854775808:8",
    },
    {
        source: `var out='';for(var f of [()=>new BigInt64Array([1]),()=>new Int8Array([1n]),()=>new Int8Array(new BigInt64Array(0)),()=>new BigInt64Array(new Int8Array(0)),()=>new Uint16Array(new ArrayBuffer(3)),()=>new Uint32Array(new ArrayBuffer(8),1)]){
            try{f();}catch(e){out+=e.name+',';}}out`,
        expected: "TypeError,TypeError,TypeError,TypeError,RangeError,RangeError,",
    },
    {
        source: `var b=new ArrayBuffer(8),d=new DataView(b),f=new Float32Array(b),u=new Uint32Array(b);f[0]=-0;d.setFloat32(4,1.5,true);[Object.is(f[0],-0),u[0],f[1],u[1]].join(':')`,
        expected: "true:2147483648:1.5:1069547520",
    },
    {
        source: `var b=new ArrayBuffer(6,{maxByteLength:12}),a=new Uint16Array(b,2),f=new Uint16Array(b,2,2);a[0]=65535;b.resize(5);
            var out=[a.length,a.byteLength,f.length,a[0]].join(':');b.resize(8);out+=':'+a.length+':'+f.length+':'+a[1];out`,
        expected: "1:2:0:65535:3:2:0",
    },
    {
        source: `var b=new ArrayBuffer(4),d=new DataView(b);d.setUint32(0,0x7fc00123,true);var a=new Float32Array(b),c=new Float32Array(a);new DataView(c.buffer).getUint32(0,true)+':'+Number.isNaN(c[0])`,
        expected: "2143289635:true",
    },
    {
        source: `var a=new Uint8Array([1,258,-1]);[a.length,a.byteLength,a.byteOffset,a[0],a[1],a[2],a[3],ArrayBuffer.isView(a),Object.prototype.toString.call(a)].join(':')`,
        expected: "3:3:0:1:2:255::true:[object Uint8Array]",
    },
    {
        source: `var b=new ArrayBuffer(4),a=new Uint8Array(b),d=new DataView(b);a[0]=17;a[1]=34;d.setUint16(2,0x3344);[d.getUint32(0),a[2],a[3],a.buffer===b].join(':')`,
        expected: "287454020:51:68:true",
    },
    {
        source: `var a=new Uint8Array(2),d=Object.getOwnPropertyDescriptor(a,'0');[d.value,d.writable,d.enumerable,d.configurable,Reflect.deleteProperty(a,'0'),Reflect.defineProperty(a,'0',{configurable:false}),Reflect.defineProperty(a,'0',{value:258}),a[0]].join(':')`,
        expected: "0:true:true:true:false:false:true:2",
    },
    {
        source: `var a=new Uint8Array(1),p=Object.getPrototypeOf(a),out='';
            for(var k of ['-0','-1','1','1.5','NaN','Infinity']){p[k]=42;a[k]={valueOf(){out+='C';return 1;}};out+=(k in a)+':'+a[k]+',';}
            out`,
        expected:
            "Cfalse:undefined,Cfalse:undefined,Cfalse:undefined,Cfalse:undefined,Cfalse:undefined,Cfalse:undefined,",
    },
    {
        source: `var a=new Uint8Array(1);a['01']=3;a['1.0']=4;a['-0.0']=5;a.x=6;a[Symbol.for('s')]=7; Reflect.ownKeys(a).map(String).join(':')`,
        expected: "0:01:1.0:-0.0:x:Symbol(s)",
    },
    {
        source: `var a=new Uint8Array(1),o=Object.create(a),v={valueOf(){throw 3;}};
            var out=Reflect.set(a,'0',v,o)+':'+(o[0]===v)+':'+a[0];
            out+=':'+Reflect.set(a,'2',v,o)+':'+Object.hasOwn(o,'2');
            Object.getPrototypeOf(a)['2']=99;out+=':'+o[2]+':'+('2' in o);out`,
        expected: "true:true:0:true:false:undefined:false",
    },
    {
        source: `var a=new Uint8Array(1),o=Object.create(Object.create(a)),v={valueOf(){throw 3;}};o[0]=v;o[2]=v;[o[0]===v,a[0],Object.hasOwn(o,'2')].join(':')`,
        expected: "true:0:false",
    },
    {
        source: `var a=new Uint8Array(1),out='';try{a[9]=1n;}catch(e){out+=e.name;}
            out+=':'+Reflect.defineProperty(a,'9',{value:{valueOf(){throw 3;}}});out`,
        expected: "TypeError:false",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8}),a=new Uint8Array(b,1,2),t=new Uint8Array(b,1);
            a[0]=9;b.resize(2);var out=[a.length,a.byteOffset,a[0],t.length,t[0]].join(':');
            b.resize(4);out+=':'+a.length+':'+a[0]+':'+a[1];b.transfer();out+=':'+a.length+':'+a.byteOffset+':'+ArrayBuffer.isView(a);out`,
        expected: "0:0::1:9:2:9:0:0:0:true",
    },
    {
        source: `var b=new ArrayBuffer(1),a=new Uint8Array(b);a[0]={valueOf(){b.transfer();return 7;}};
            [a[0],Reflect.ownKeys(a).length,Reflect.deleteProperty(a,'0'),a.buffer===b].join(':')`,
        expected: ":0:true:true",
    },
    {
        source: `var a=new Uint8Array(1),out='';try{Object.freeze(a);}catch(e){out+=e.name;}
            out+=':'+Object.isExtensible(a)+':'+Object.isFrozen(a);a[0]=5;out+=':'+a[0];
            var r=new Uint8Array(new ArrayBuffer(1,{maxByteLength:2}));out+=':'+Reflect.preventExtensions(r)+':'+Object.isExtensible(r);out`,
        expected: "TypeError:false:false:5:false:true",
    },
    {
        source: `var order='';var src={get length(){order+='L';return 2;},get 0(){order+='0';return 3;},get 1(){order+='1';return 4;}};
            var target=(function(){}).bind(null);Object.defineProperty(target,'prototype',{get(){order+='P';return null;}});
            var a=Reflect.construct(Uint8Array,[src],target);order+':'+a[0]+':'+a[1]`,
        expected: "PL01:3:4",
    },
    {
        source: `var order='',n=0;var src={[Symbol.iterator](){return {next(){order+='N';return n++<2?{value:{valueOf(){order+='V';return 7;}},done:false}:{done:true};}};}};
            var a=new Uint8Array(src);order+':'+a[0]+':'+a[1]`,
        expected: "NNNVV:7:7",
    },
    {
        source: `var a=new Uint8Array([1,2]);Object.defineProperty(a,'length',{get(){throw 1;}});Object.defineProperty(a,'constructor',{get(){throw 2;}});var b=new Uint8Array(a);a[0]=7;[b[0],b[1],b.buffer!==a.buffer].join(':')`,
        expected: "1:2:true",
    },
    {
        source: `class A extends Uint8Array{}var a=new A([3]);[a instanceof A,a.length,a[0],Uint8Array.name,Uint8Array.length,Uint8Array.BYTES_PER_ELEMENT,Uint8Array.prototype.BYTES_PER_ELEMENT,Object.getPrototypeOf(Uint8Array).name].join(':')`,
        expected: "true:1:3:Uint8Array:3:1:1:TypedArray",
    },
];
for (const entry of cases) {
    const actual = run(entry.source);
    if (actual !== entry.expected) {
        throw new Error(entry.source + " expected " + entry.expected + " got " + actual);
    }
}
const realm = new Realm((_line: string) => {}, "script");
run("var a=new Uint8Array(10000); ''", realm);
for (const source of [
    "Reflect.ownKeys(a)",
    "Object.keys(a)",
    "Object.assign({},a)",
    "JSON.stringify(a)",
    "for(var k in a){}",
]) {
    const prepared = prepareBoundedScript({ id: "typed-keys-budget", text: source }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("keys preparation");
    }
    const result = evaluateScript(
        createScriptSession({ maxSteps: 100, maxCalls: 16 }),
        prepared.record,
    ).completion;
    if (result.type !== "throw" || result.origin.kind !== "resource-limit") {
        throw new Error("unbounded keys: " + source);
    }
}
console.log("TypedArray passed");
