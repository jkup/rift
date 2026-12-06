import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function passes(text: string): void {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "iterator-joint", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind === "ready") {
        const result = evaluateScript(createScriptSession(), prepared.record).completion;
        check(
            result.type === "normal" && result.value.kind === "boolean" && result.value.value,
            "result: " + text,
        );
    }
}
for (const text of [
    "Iterator.concat([1,2],[],[3]).toArray().join(',')==='1,2,3'",
    "var log='',a={get [Symbol.iterator](){log+='g';return function(){log+='i';return [1][Symbol.iterator]()}}};var h=Iterator.concat(a);var before=log;h.next();before==='g'&&log==='gi'",
    "var log='',a={[Symbol.iterator](){log+='i';return this},next(){return {value:1}},return(){log+='r';return {}}};var h=Iterator.concat(a);h.return();log===''&&h.next().done",
    "var log='',a={[Symbol.iterator](){return this},next(){return {value:1}},return(){log+='a';return {}}};var h=Iterator.concat(a,{[Symbol.iterator](){log+='b';return this}});h.next();h.return();log==='a'&&h.next().done",
    "Iterator.zip([[1,2],[3]]).toArray().map(a=>a.join(',')).join(';')==='1,3'",
    "Iterator.zip([[1],[2,3]],{mode:'longest',padding:[4,5]}).toArray().map(a=>a.join(',')).join(';')==='1,2;4,3'",
    "var row=Iterator.zipKeyed({a:[1],b:undefined,['__proto__']:[2]}).next().value;Object.getPrototypeOf(row)===null&&row.a===1&&row.__proto__===2&&Reflect.ownKeys(row).join(',')==='a,__proto__'",
    "var sym=Symbol(),o={[sym]:[7],a:[3]};var row=Iterator.zipKeyed(o).next().value;row[sym]===7&&Reflect.ownKeys(row)[1]===sym",
    "var log='',a={next(){return {value:1}},return(){log+='a';throw 1}},b={next(){return {value:2}},return(){log+='b';throw 2}},h=Iterator.zip([a,b]);var result=false;try{h.return()}catch(e){result=e===2}result&&log==='ba'&&h.next().done",
    "var log='',a={next(){throw 3},return(){log+='a';return {}}},b={next(){return {value:2}},return(){log+='b';throw 2}},h=Iterator.zip([a,b]);var result=false;try{h.next()}catch(e){result=e===3}result&&log==='b'&&h.next().done",
    "var read=0,h=Iterator.zip([[],{next(){return {done:true,get value(){read++;throw 1}}}}],{mode:'strict'});h.next().done&&read===0",
    "var h=Iterator.zip([[1],[]],{mode:'strict'}),result=false;try{h.next()}catch(e){result=e instanceof TypeError}result&&h.next().done",
    "var h,n=0;var a={next(){try{h.next()}catch(e){if(e instanceof TypeError)n++}return {value:1}},return(){try{h.return()}catch(e){if(e instanceof TypeError)n++}return {}}};h=Iterator.zip([a]);h.next();h.return();n===2",
    "var a=Iterator.concat([1]),b=Iterator.zip([[2]]),c=[3].values().map(x=>x);Object.getPrototypeOf(a)===Object.getPrototypeOf(b)&&Object.getPrototypeOf(b)===Object.getPrototypeOf(c)&&a.next.call(b).value[0]===2&&b.next.call(c).value===3",
    "var log='',a={next(){return {value:1}},return(){log+='a';return {}}};var h=Iterator.zip([a]);Object.defineProperty(a,'return',{value(){log+=h.next().done?'d':'x';return {}}});h.return();log==='d'",
    "var log='',a={next(){return {value:1}},return(){log+='a';return {}}},outer={[Symbol.iterator](){return this},next(){return log===''?(log+='n',{value:a}):{value:1}},return(){log+='o';return {}}};try{Iterator.zip(outer)}catch(e){}log==='nao'",
]) {
    passes(text);
}
console.log("Joint iteration passed");
