import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { unsupportedFailure } from "../src/runtime.js";

function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function passes(text: string, realm = new Realm((_line: string) => {}, "script")): void {
    const session = createScriptSession();
    const prepared = prepareBoundedScript({ id: "array-from-async", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind !== "ready") {
        return;
    }
    check(
        evaluateScript(session, prepared.record).completion.type === "normal",
        "execute: " + text,
    );
    check(drainScriptJobs(session).failures.length === 0, "jobs: " + text);
    const after = prepareBoundedScript({ id: "result", text: "result" }, realm);
    check(after.kind === "ready", "result prepares");
    if (after.kind === "ready") {
        const result = evaluateScript(session, after.record).completion;
        check(
            result.type === "normal" && result.value.kind === "boolean" && result.value.value,
            "value: " + text,
        );
    }
}
for (const text of [
    "var result=false;Array.fromAsync([Promise.resolve(2),3],async(v,i)=>v+i).then(a=>result=a.join(',')==='2,4');",
    "var result=false;Array.fromAsync({length:3,0:Promise.resolve(4),2:6},(v,i)=>v===undefined?i:v).then(a=>result=a.join(',')==='4,1,6');",
    "var result=false,p=Promise.resolve(7),n=0;Array.fromAsync({[Symbol.asyncIterator](){return this},next(){return {done:n++>0,value:p}}}).then(a=>result=a[0]===p);",
    "var result=false,log='',n=0;function C(){log+='C'+arguments.length}var o={get [Symbol.asyncIterator](){log+='a';return undefined},get [Symbol.iterator](){log+='s';return function(){log+='i';return {get next(){log+='n';return ()=>({done:true})}}}}};Array.fromAsync.call(C,o).then(a=>result=log==='asinC0'&&a instanceof C&&a.length===0);",
    "var result=false,n=0,marker={};var o={[Symbol.asyncIterator](){return this},next(){return {value:1}},async return(){await 0;n++;throw 7}};Array.fromAsync(o,()=>{throw marker}).then(()=>{},e=>result=e===marker&&n===1);",
    "var result=false,n=0,marker={};var o={[Symbol.asyncIterator](){return this},next(){return {value:1}},return(){n++;return 1}};Array.fromAsync(o,()=>Promise.reject(marker)).then(()=>{},e=>result=e===marker&&n===1);",
    "var result=false,n=0,marker={};Array.fromAsync({[Symbol.asyncIterator](){return this},next(){throw marker},return(){n++}}).then(()=>{},e=>result=e===marker&&n===0);",
    "var result=false,n=0,marker={};Array.fromAsync({[Symbol.asyncIterator](){return this},next(){return {get done(){throw marker}}},return(){n++}}).then(()=>{},e=>result=e===marker&&n===0);",
    "var result=false,n=0,marker={};function* g(){try{yield Promise.reject(marker)}finally{n++}}Array.fromAsync(g()).then(()=>{},e=>result=e===marker&&n===1);",
    "var result=false,n=0;function C(){return Object.preventExtensions({})}var o={[Symbol.iterator](){return this},next(){return {value:1}},return(){n++;return {}}};Array.fromAsync.call(C,o).then(()=>{},e=>result=e instanceof TypeError&&n===1);",
    "var result=false,n=0;function C(){return Object.defineProperty({},'length',{value:0})}var o={[Symbol.asyncIterator](){return this},next(){return {done:true}},return(){n++}};Array.fromAsync.call(C,o).then(()=>{},e=>result=e instanceof TypeError&&n===0);",
    "var result=false,n=0;Array.fromAsync({get [Symbol.asyncIterator](){n++;throw 1}},7).then(()=>{},e=>result=e instanceof TypeError&&n===0);",
    "var result=false,log='';var a={length:2,get 0(){log+='a';return {then(r){log+='b';r(1)}}},get 1(){log+='d';return 2}};Array.fromAsync(a,async v=>{log+='c';return v}).then(()=>result=log==='abcdc');",
    "var result=false;var d=Object.getOwnPropertyDescriptor(Array,'fromAsync');result=d.writable&&!d.enumerable&&d.configurable&&Array.fromAsync.length===1&&Array.fromAsync.name==='fromAsync';try{new Array.fromAsync()}catch(e){result=result&&e instanceof TypeError}",
]) {
    passes(text);
}
{
    const realm = new Realm((_line: string) => {}, "script");
    const foreign = new Realm((_line: string) => {}, "script");
    const array = foreign.globalObject.getOwnProperty("Array");
    check(array !== undefined && array.kind === "data", "foreign Array");
    if (array !== undefined && array.kind === "data") {
        realm.defineScriptGlobal("ForeignArray", { value: array.value });
    }
    realm.defineScriptGlobal("foreignPromisePrototype", {
        value: { kind: "object", object: foreign.promisePrototype },
    });
    passes(
        "var result=false,p=ForeignArray.fromAsync([1]);if(Object.getPrototypeOf(p)!==foreignPromisePrototype)throw 1;p.then(a=>result=a instanceof ForeignArray&&a[0]===1)",
        realm,
    );
}
for (const afterAwait of [false, true]) {
    const realm = new Realm((_line: string) => {}, "script");
    const stop = realm.createBuiltin("stop", 0, (_receiver, _args, _active, loc) =>
        unsupportedFailure("runtime.weak-symbol-key", "TypeError", "test stop", loc),
    );
    realm.defineScriptGlobal("stop", { value: { kind: "object", object: stop } });
    const text = afterAwait
        ? "Array.fromAsync([1],()=>stop()).catch(()=>{});"
        : "Array.fromAsync({get [Symbol.asyncIterator](){stop()}}).catch(()=>{});";
    const prepared = prepareBoundedScript({ id: "stop", text }, realm);
    check(prepared.kind === "ready", "stop prepares");
    if (prepared.kind === "ready") {
        const session = createScriptSession();
        const result = evaluateScript(session, prepared.record).completion;
        const jobs = drainScriptJobs(session);
        check(
            afterAwait
                ? jobs.failures.length === 1
                : result.type === "throw" && result.origin.kind === "unsupported-operation",
            "engine stop escapes promise rejection",
        );
    }
}
console.log("Array.fromAsync passed");
