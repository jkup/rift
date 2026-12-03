import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function evaluate(text: string, realm: Realm = new Realm((_line: string) => {}, "script")): string {
    const prepared = prepareBoundedScript({ id: "data-view", text }, realm);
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
        source: `var b=new ArrayBuffer(8);var v=new DataView(b,1,4); var d=Object.getOwnPropertyDescriptor(DataView.prototype,'buffer');
            [v.buffer===b,v.byteLength,v.byteOffset,ArrayBuffer.isView(v),ArrayBuffer.isView(DataView.prototype),
            DataView.name,DataView.length,DataView.prototype.setUint16.length,
            d.get.name,d.get.length,d.set,d.enumerable,d.configurable,Object.prototype.toString.call(v)].join('|')`,
        expected: "true|4|1|true|false|DataView|1|2|get buffer|0||false|true|[object DataView]",
    },
    {
        source: `var b=new ArrayBuffer(8),a=new DataView(b),v=new DataView(b,1,4);
            v.setUint32(0,0x89abcdef); [a.getUint8(1),a.getUint8(4),v.getUint32(0),v.getUint32(0,true),v.getInt8(0)].join(':')`,
        expected: "137:239:2309737967:4023233417:-119",
    },
    {
        source: `var v=new DataView(new ArrayBuffer(8)); var out='';
            for(var k of ['Int8','Uint8','Int16','Uint16','Int32','Uint32']) {
                v['set'+k](0,-1);out+=v['get'+k](0)+',';
            } out`,
        expected: "-1,255,-1,65535,-1,4294967295,",
    },
    {
        source: `var v=new DataView(new ArrayBuffer(8));v.setFloat64(0,-0,true);
            var out=Object.is(v.getFloat64(0,true),-0)+':'+v.getUint8(7);
            v.setFloat32(0,1.5);out+=':'+v.getFloat32(0)+':'+v.getUint32(0);
            v.setFloat64(0,Infinity);out+=':'+v.getFloat64(0);out`,
        expected: "true:128:1.5:1069547520:Infinity",
    },
    {
        source: `var v=new DataView(new ArrayBuffer(8));var out='';
            for(var n of [NaN,Infinity,-Infinity,257.9,-257.9,4294967297,1e100]) {
                v.setInt8(0,n);out+=v.getInt8(0)+',';
            }out`,
        expected: "0,0,0,1,-1,1,0,",
    },
    {
        source: `var v=new DataView(new ArrayBuffer(8));var out='';
            for(var n of [-0,1,1.00048828125,1.00146484375,65504,65520,2**-24,2**-25]) {
                v.setFloat16(1,n,true);out+=v.getUint16(1,true)+',';
            } v.setFloat16(0,NaN);out+=Number.isNaN(v.getFloat16(0));out`,
        expected: "32768,15360,15360,15362,31743,31744,1,0,true",
    },
    {
        source: `var v=new DataView(new ArrayBuffer(8));v.setBigInt64(0,-1n);
            var out=v.getBigUint64(0)+':'+v.getBigInt64(0);
            v.setBigUint64(0,18446744073709551617n,true);out+=':'+v.getBigUint64(0,true);
            v.setBigInt64(0,true);out+=':'+v.getBigInt64(0);out`,
        expected: "18446744073709551615:-1:1:1",
    },
    {
        source: `var v=new DataView(new ArrayBuffer(8));var out='';
            for(var f of [()=>v.setBigInt64(0,1),()=>v.setFloat64(0,1n),()=>v.setUint8(Symbol(),0),()=>DataView(v.buffer),()=>new DataView({})]) {
                try {f();}catch(e){out+=e.name+',';}
            }out`,
        expected: "TypeError,TypeError,TypeError,TypeError,TypeError,",
    },
    {
        source: `var b=new ArrayBuffer(4),v=new DataView(b),order='';
            try{v.setUint16({valueOf(){order+='I';return 4;}},{valueOf(){order+='V';return 1;}});}catch(e){order+=e.name;}
            try{v.setUint8({valueOf(){order+='i';return 0;}},{valueOf(){order+='v';b.transfer();return 1;}});}catch(e){order+=e.name;}
            try{v.getUint8({valueOf(){order+='D';return 0;}});}catch(e){order+=e.name;}order`,
        expected: "IVRangeErrorivTypeErrorDTypeError",
    },
    {
        source: `var b=new ArrayBuffer(8,{maxByteLength:16}),fixed=new DataView(b,2,4),tracking=new DataView(b,2);
            fixed.setUint8(0,17);b.resize(3);var out=tracking.byteLength+':'+tracking.getUint8(0);
            out+=':'+fixed.byteLength;try{fixed.getUint8(0);}catch(e){out+=':'+e.name;}
            b.resize(8);out+=':'+fixed.byteLength+':'+fixed.getUint8(0)+':'+fixed.getUint8(1);
            b.resize(1);out+=':'+tracking.byteOffset;b.resize(2);out+=':'+tracking.byteLength;out`,
        expected: "1:17:0:TypeError:4:17:0:0:0",
    },
    {
        source: `var b=new ArrayBuffer(4),v=new DataView(b);b.transfer();var out=v.buffer===b;
            for(var k of ['byteLength','byteOffset']){out+=':'+v[k];}
            out+':'+ArrayBuffer.isView(v)`,
        expected: "true:0:0:true",
    },
    {
        source: `var b=new ArrayBuffer(8,{maxByteLength:16}),order='';var target=(function(){}).bind(null);
            Object.defineProperty(target,'prototype',{get(){order+='P';b.resize(2);return null;}});
            try{Reflect.construct(DataView,[b,{valueOf(){order+='O';return 1;}},{valueOf(){order+='L';return 4;}}],target);}catch(e){order+=e.name;}order`,
        expected: "OLPRangeError",
    },
    {
        source: `var b=new ArrayBuffer(8),order='';var target=(function(){}).bind(null);
            Object.defineProperty(target,'prototype',{get(){order+='P';return null;}});
            try{Reflect.construct(DataView,[b,0,{valueOf(){order+='L';b.transfer();return 1;}}],target);}catch(e){order+=e.name;}order`,
        expected: "LPTypeError",
    },
    {
        source: `class V extends DataView{}var b=new ArrayBuffer(3),v=new V(b,1);v.setUint8(0,255);
            [v instanceof V,v.byteOffset,v.byteLength,v.getUint8(0)].join(':')`,
        expected: "true:1:2:255",
    },
    {
        source: `var v=new DataView(new ArrayBuffer(4));Object.defineProperty(v,'byteLength',{value:99});
            Object.defineProperty(v,'byteOffset',{value:99}); var out='';
            try{v.getUint32(1);}catch(e){out+=e.name;}v.setUint32(0,7,{valueOf(){throw 3;}});out+':'+v.getUint32(0,true)`,
        expected: "RangeError:7",
    },
];
for (const entry of cases) {
    const actual = evaluate(entry.source);
    if (actual !== entry.expected) {
        throw new Error(entry.source + " expected " + entry.expected + " got " + actual);
    }
}
const owner = new Realm((_line: string) => {}, "script");
const caller = new Realm((_line: string) => {}, "script");
evaluate(
    "var Target=(function(){}).bind(null); Object.defineProperty(Target,'prototype',{value:null}); ''",
    owner,
);
for (const name of ["Target", "DataView", "ArrayBuffer"]) {
    const descriptor = owner.globalObject.getOwnProperty(name);
    if (descriptor === undefined || descriptor.kind !== "data") {
        throw new Error("missing foreign builtin");
    }
    caller.defineScriptGlobal("Foreign" + name, { value: descriptor.value });
}
const foreign = evaluate(
    `var b=Reflect.construct(ArrayBuffer,[8],ForeignTarget);
    var v=Reflect.construct(DataView,[b],ForeignTarget);
    var moved=ForeignArrayBuffer.prototype.transfer.call(b);
    [Object.getPrototypeOf(b)===ForeignArrayBuffer.prototype,
    Object.getPrototypeOf(v)===ForeignDataView.prototype,
    Object.getPrototypeOf(moved)===ForeignArrayBuffer.prototype,
    v.byteLength,v.byteOffset].join(':')`,
    caller,
);
if (foreign !== "true:true:true:0:0") {
    throw new Error("binary constructor Realm selection: " + foreign);
}
console.log("DataView passed");
