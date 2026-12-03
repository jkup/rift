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
        source: `var a=Uint8Array.fromHex('00fF7b');[a.toHex(),a.toBase64(),Uint8Array.fromBase64('AP97').join(','),Uint8Array.fromBase64('x-_y',{alphabet:'base64url'}).toBase64({alphabet:'base64url',omitPadding:true}),Uint8Array.fromHex('ff').toBase64({omitPadding:true})].join(':')`,
        expected: "00ff7b:AP97:0,255,123:x-_y:/w",
    },
    {
        source: `var b=new Uint8Array([9,9,9,9,9]),a=b.subarray(1,4),r=a.setFromHex('123456zz');var out=[r.read,r.written,b.toHex()].join(':');
            try{a.setFromHex('aaffzz');}catch(e){out+=':'+e.name;}out+=':'+b.toHex();
            try{a.setFromHex('123');}catch(e){out+=':'+e.name;}out+':'+b.toHex()`,
        expected: "6:3:0912345609:SyntaxError:09aaff5609:SyntaxError:09aaff5609",
    },
    {
        source: `var a=new Uint8Array(5),r=a.setFromBase64('Zm9vYmFy');[r.read,r.written,a.toHex()].join(':')`,
        expected: "4:3:666f6f0000",
    },
    {
        source: `var a=new Uint8Array(5),out='';try{a.setFromBase64('Zm9vZh==',{lastChunkHandling:'strict'});}catch(e){out=e.name;}out+':'+a.toHex()+':'+Uint8Array.fromBase64('Zh==').toHex()+':'+Uint8Array.fromBase64('Zm9vZg',{lastChunkHandling:'stop-before-partial'}).toHex()`,
        expected: "SyntaxError:666f6f0000:66:666f6f",
    },
    {
        source: `var a=new Uint8Array(0),r=a.setFromBase64('!');var out=r.read+':'+r.written;try{a.setFromHex('x');}catch(e){out+=':'+e.name;}out`,
        expected: "0:0:SyntaxError",
    },
    {
        source: `var a=new Uint8Array([1]),order='';try{a.toBase64({get alphabet(){order+='A';a.buffer.transfer();return 'base64';},get omitPadding(){order+='P';return false;}});}catch(e){order+=':'+e.name;}order`,
        expected: "AP:TypeError",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8}),a=new Uint8Array(b),order='';var r=a.setFromBase64('Zg==',{get alphabet(){order+='A';b.resize(1);return 'base64';},get lastChunkHandling(){order+='L';return 'strict';}});[order,r.read,r.written,a.toHex()].join(':')`,
        expected: "AL:4:1:66",
    },
    {
        source: `var out='';try{Uint8Array.fromBase64('Zg==',{alphabet:{toString(){out+='bad';return 'base64';}}});}catch(e){out+=e.name;}
            try{Uint8Array.prototype.toHex.call(new Uint8ClampedArray(1));}catch(e){out+=':'+e.name;}
            var a=Uint8Array.fromHex.call(function(){throw 1;},'ff');out+':'+a[0]+':'+(Object.getPrototypeOf(a)===Uint8Array.prototype)`,
        expected: "TypeError:TypeError:255:true",
    },
    {
        source: `var a=new Float64Array([NaN,3,0,-0,2,NaN,-Infinity,Infinity]);var same=a.sort()===a;
            [same,a.join(','),Object.is(a[1],-0),Object.is(a[2],0),Number.isNaN(a[6]),Number.isNaN(a[7])].join(':')`,
        expected: "true:-Infinity,0,0,2,3,Infinity,NaN,NaN:true:true:true:true",
    },
    {
        source: `var a=new BigInt64Array([3n,-1n,2n]);var b=a.toSorted();[a.join(','),b.join(','),a.sort((x,y)=>Number(y-x)).join(',')].join(':')`,
        expected: "3,-1,2:-1,2,3:3,2,-1",
    },
    {
        source: `var a=new Uint8Array([21,11,22,12,23,13]);a.sort((x,y)=>Math.floor(x/10)-Math.floor(y/10));a.join(',')`,
        expected: "11,12,13,21,22,23",
    },
    {
        source: `var a=new Uint8Array([3,2,1]),out='';try{a.sort(()=>{throw 7;});}catch(e){out+=e;}out+=':'+a.join(',');
            var b=new Uint8Array([3,2,1]);var c=b.toSorted((x,y)=>{if(!b.buffer.detached)b.buffer.transfer();return x-y;});out+':'+c.join(',')+':'+b.length`,
        expected: "7:3,2,1:1,2,3:0",
    },
    {
        source: `var a=new Uint8Array([3,2,1]);Object.defineProperty(a,'constructor',{get(){throw 9;}});var b=a.toSorted();var c=new Uint8Array([1,2]);c.sort(()=>NaN);b.join(',')+':'+c.join(',')`,
        expected: "1,2,3:1,2",
    },
    {
        source: `var a=new Uint16Array([1,2,3,4]),v=a.subarray(1,-1),s=a.slice(1,-1);v[0]=9;
            [a.join(','),v.join(','),s.join(','),v.buffer===a.buffer,s.buffer===a.buffer,v.byteOffset].join(':')`,
        expected: "1,9,3,4:9,3:2,3:true:false:2",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8}),a=new Uint8Array(b),v=a.subarray(1),f=a.subarray(1,3);b.resize(8);v[0]=9;
            [v.length,f.length,a[1],v.byteOffset].join(':')`,
        expected: "7:2:9:1",
    },
    {
        source: `var a=new Uint8Array([1,2,3,4]);a.constructor={[Symbol.species]:function(n){return new Uint8Array(a.buffer,1,n);}};var s=a.slice(0,3);a.join(',')+':'+s.join(',')`,
        expected: "1,1,1,1:1,1,1",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8}),a=new Uint8Array(b);a.set([1,2,3,4]);
            a.constructor={[Symbol.species]:function(n){b.resize(2);return new Uint8Array(n);}};a.slice(1).join(',')`,
        expected: "2,0,0",
    },
    {
        source: `var a=new Uint8Array([1,2]),out='';a.constructor={[Symbol.species]:function(){return new Uint8Array(0);}};out+=a.subarray(0).length;
            try{a.slice(0);}catch(e){out+=':'+e.name;}out`,
        expected: "0:TypeError",
    },
    {
        source: `class A extends Uint8Array{}var a=new A([1,2,3]);Object.defineProperty(a,'constructor',{get(){throw 7;}});
            var r=a.toReversed(),w=a.with(-1,9);[r.join(','),w.join(','),a.join(','),r instanceof A,w instanceof A,r instanceof Uint8Array].join(':')`,
        expected: "3,2,1:1,2,9:1,2,3:false:false:true",
    },
    {
        source: `var b=new ArrayBuffer(12,{maxByteLength:16}),a=new Float32Array(b);a.set([1,2,3]);
            var r=a.with(0,{valueOf(){b.resize(4);return 9;}});[r[0],Number.isNaN(r[1]),Number.isNaN(r[2])].join(':')`,
        expected: "9:true:true",
    },
    {
        source: `var a=new Uint8Array(1),order='';try{a.with(8,{valueOf(){order+='V';return 1;}});}catch(e){order+=e.name;}
            var b=new Uint8Array(2);b.constructor={[Symbol.species]:function(n){b.buffer.transfer();return new Uint8Array(n);}};order+=':'+b.slice(0,0).length;order`,
        expected: "VRangeError:0",
    },
    {
        source: `var a=new Uint8Array([1,2,3,4]);var x=a.fill(9,1,3)===a;var y=a.copyWithin(1,0,3)===a;var z=a.reverse()===a;[x,y,z,a.join(',')].join(':')`,
        expected: "true:true:true:9,9,1,1",
    },
    {
        source: `var a=new Uint8Array([1,2,3,4]);a.set(new Uint8Array(a.buffer,0,3),1);var b=new Uint8Array([1,2,3,4]);b.set(new Uint8Array(b.buffer,1,3),0);a.join(',')+':'+b.join(',')`,
        expected: "1,1,2,3:2,3,4,4",
    },
    {
        source: `var b=new ArrayBuffer(8),a=new Uint8Array(b),s=new Uint16Array(b,0,3);s[0]=257;s[1]=514;s[2]=771;a.set(s,2);a.join(',')`,
        expected: "1,1,1,2,3,3,0,0",
    },
    {
        source: `var b=new ArrayBuffer(12),d=new DataView(b);d.setUint32(0,0x7fc00123,true);d.setUint32(4,0x7fc00456,true);var a=new Float32Array(b);a.copyWithin(1,0,2);[d.getUint32(4,true),d.getUint32(8,true)].join(':')`,
        expected: "2143289635:2143290454",
    },
    {
        source: `var b=new ArrayBuffer(4,{maxByteLength:8}),a=new Uint8Array(b);a.set([1,2,3,4]);var order='';
            a.fill({valueOf(){order+='V';return 7;}},{valueOf(){order+='S';return 0;}},{valueOf(){order+='E';b.resize(2);return 4;}});order+':'+a.join(',')`,
        expected: "VSE:7,7",
    },
    {
        source: `var a=new Uint8Array([1,2]),order='';var src={get length(){order+='L';return 2;},get 0(){order+='0';a.buffer.transfer();return {valueOf(){order+='V';return 4;}};},get 1(){order+='1';return 5;}};
            a.set(src,{valueOf(){order+='O';return 0;}});order+':'+a.length`,
        expected: "OL0V1:0",
    },
    {
        source: `var a=new Uint8Array(1),out='';a.buffer.transfer();
            try{a.set([],{valueOf(){out+='O';return -1;}});}catch(e){out+=e.name;}
            var b=new Uint8Array(0);try{b.set({get length(){out+='L';return 0;}},Infinity);}catch(e){out+=':'+e.name;}
            try{b.set(new BigInt64Array(0));}catch(e){out+=':'+e.name;}out`,
        expected: "ORangeErrorL:RangeError:TypeError",
    },
    {
        source: `var a=new Uint8Array(2),out='';try{a.fill({valueOf(){a.buffer.transfer();return 1;}},0,0);}catch(e){out+=e.name;}
            var b=new Uint8Array(2);var r=b.copyWithin({valueOf(){b.buffer.transfer();return 2;}},0);out+':'+(r===b)`,
        expected: "TypeError:true",
    },
    {
        source: `var a=new Uint8Array([1,2,3]),trace='';var m=a.map(function(v,i,o){trace+=i+':'+(o===a)+':'+arguments.length+';';return v+this.n;},{n:3});
            [trace,m.join(','),a.filter(v=>v%2).join(','),a.every(v=>v>0),a.some(v=>v===2),a.find(v=>v>1),a.findIndex(v=>v>1),a.findLast(v=>v>1),a.findLastIndex(v=>v>1)].join('|')`,
        expected: "0:true:3;1:true:3;2:true:3;|4,5,6|1,3|true|true|2|1|3|2",
    },
    {
        source: `var a=new Uint8Array([1,2,3]),out='';a.forEach(function(v,i,o){out+=v+':'+i+':'+(o===a)+';';});
            [out,a.reduce((x,y)=>x+y),a.reduceRight((x,y)=>x-y),a.reduce((x,y)=>x+y,10),new Uint8Array(0).reduce((x,y)=>1,undefined)].join('|')`,
        expected: "1:0:true;2:1:true;3:2:true;|6|0|16|",
    },
    {
        source: `var a=new Uint8Array([1,2,3]),out='';a.forEach(function(v,i){out+=String(v)+',';if(i===0)a.buffer.transfer();});out`,
        expected: "1,undefined,undefined,",
    },
    {
        source: `var a=new Uint8Array([1,2]),out='';a.constructor={get [Symbol.species](){out+='S';return function(n){out+='C';return new Uint16Array(n);};}};
            var m=a.map(v=>{out+='M';return 300+v;});out+=':'+m[0]+':'+m[1]+':'+(m instanceof Uint16Array);out`,
        expected: "SCMM:301:302:true",
    },
    {
        source: `var a=new Uint8Array([1,2]),out='';a.constructor={get [Symbol.species](){out+='S';return function(n){out+='C'+n;return new Uint8Array(n);};}};
            var m=a.filter(v=>{out+='F';return v===2;});out+':'+m[0]`,
        expected: "FFSC1:2",
    },
    {
        source: `var a=new Uint8Array([1,2]);a.constructor={[Symbol.species]:function(n){a.buffer.transfer();return new Float64Array(n);}};
            var m=a.map(v=>v);[Number.isNaN(m[0]),Number.isNaN(m[1])].join(':')`,
        expected: "true:true",
    },
    {
        source: `var a=new Uint8Array(0),out='';a.constructor={[Symbol.species]:BigInt64Array};
            for(var f of [()=>a.map(x=>x),()=>a.filter(x=>true),()=>a.reduce(x=>x),()=>a.every(null)]){
                try{f();}catch(e){out+=e.name+',';}}out`,
        expected: "TypeError,TypeError,TypeError,TypeError,",
    },
    {
        source: `var a=new Float64Array([NaN,-0,3,3]);[a.includes(NaN),a.indexOf(NaN),a.indexOf(0),a.lastIndexOf(3),a.lastIndexOf(3,undefined),a.at(-1),a.at(99),a.join('|'),a.toString(),a.toString===Array.prototype.toString].join(':')`,
        expected: "true:-1:1:3:-1:3::NaN|0|3|3:NaN,0,3,3:true",
    },
    {
        source: `var a=new Uint8Array([1,2]);Object.defineProperty(a,'length',{get(){throw 1;}});var i=Array.prototype.values.call(a);
            [i.next().value,i.next().value,i.next().done,Array.from(a.keys()).join(','),Array.from(a.entries()).map(x=>x.join('=')).join(','),a[Symbol.iterator]===a.values].join(':')`,
        expected: "1:2:true:0,1:0=1,1=2:true",
    },
    {
        source: `var b=new ArrayBuffer(2,{maxByteLength:4}),a=new Uint8Array(b),i=a.values();a[0]=1;a[1]=2;var out=i.next().value;
            b.resize(4);a[2]=3;out+=':'+i.next().value+':'+i.next().value;b.resize(0);out+=':'+i.next().done;b.resize(4);out+=':'+i.next().done;out`,
        expected: "1:2:3:true:true",
    },
    {
        source: `var b=new ArrayBuffer(2,{maxByteLength:4}),a=new Uint8Array(b,0,2),i=a.values();a[0]=5;b.resize(1);var out='';
            try{i.next();}catch(e){out+=e.name;}b.resize(2);out+=':'+i.next().value;b.transfer();try{i.next();}catch(e){out+=':'+e.name;}out`,
        expected: "TypeError:5:TypeError",
    },
    {
        source: `var a=new Uint8Array([1,2]),b=new Uint8Array([1,2]);
            var yes=a.includes(undefined,{valueOf(){a.buffer.transfer();return 0;}});
            var no=b.indexOf(undefined,{valueOf(){b.buffer.transfer();return 0;}});yes+':'+no`,
        expected: "true:-1",
    },
    {
        source: `var a=new Uint8Array([1,2,3]);var out=a.join({toString(){a.buffer.transfer();return '-';}});
            Number.prototype.toLocaleString=function(){return 'n'+this;};var b=new Uint8Array([4,5]);out+':'+b.toLocaleString()`,
        expected: "--:n4,n5",
    },
    {
        source: `class A extends Uint16Array{}var a=A.of(1,65537),b=A.from({0:3,1:4,length:2},function(v,i){return v+i+this.x;},{x:2});
            [a instanceof A,a[0],a[1],b instanceof A,b[0],b[1],Uint8Array.from.length,Uint8Array.of.length].join(':')`,
        expected: "true:1:1:true:5:7:1:0",
    },
    {
        source: `var out='',n=0;var src={[Symbol.iterator](){out+='I';return {next(){out+='N';return n++<2?{value:n}:{done:true};}};}};
            function C(len){out+='C'+len;return new Uint8Array(len);}
            var a=Uint8Array.from.call(C,src,function(v,i){out+='M'+i;return v;});out+':'+a[0]+':'+a[1]`,
        expected: "INNNC2M0M1:1:2",
    },
    {
        source: `var out='';var src={get [Symbol.iterator](){out+='I';},get length(){out+='L';return 2;},get 0(){out+='0';return 7;},get 1(){out+='1';return 8;}};
            function C(len){out+='C'+len;return new Uint8Array(len);}
            Uint8Array.from.call(C,src,function(v,i){out+='M'+i;return v;});out`,
        expected: "ILC20M01M1",
    },
    {
        source: `var out='';var src={get [Symbol.iterator](){out+='wrong';return null;}};
            try{Uint8Array.from.call({},src,7);}catch(e){out+=e.name;}
            try{Uint8Array.from(src,7);}catch(e){out+=':'+e.name;}
            for(var C of [function(){return {};},function(){return new Uint8Array(0);},function(){var a=new Uint8Array(2);a.buffer.transfer();return a;}]){
                try{Uint8Array.of.call(C,1);}catch(e){out+=':'+e.name;}}out`,
        expected: "TypeError:TypeError:TypeError:TypeError:TypeError",
    },
    {
        source: `var a=Uint8Array.from('12');var b=BigInt64Array.of(1n,-2n);[a[0],a[1],b[0],b[1]].join(':')`,
        expected: "1:2:1:-2",
    },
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
run("var a=new Uint8Array(10000),spaces=' '.repeat(1000),encoded='AA'.repeat(1000); ''", realm);
for (const source of [
    "Reflect.ownKeys(a)",
    "Object.keys(a)",
    "Object.assign({},a)",
    "JSON.stringify(a)",
    "for(var k in a){}",
    "a.toBase64()",
    "a.toHex()",
    "Uint8Array.fromBase64(spaces)",
    "Uint8Array.fromHex(encoded)",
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
