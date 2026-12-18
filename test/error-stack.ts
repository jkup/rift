import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function passes(text: string, realm = new Realm((_line: string) => {}, "script")): void {
    const prepared = prepareBoundedScript({ id: "error-stack", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind === "ready") {
        const result = evaluateScript(createScriptSession(), prepared.record).completion;
        check(
            result.type === "normal" && result.value.kind === "boolean" && result.value.value,
            "value: " + text,
        );
    }
}
for (const text of [
    "var e=new Error('x'),s=e.stack;typeof s==='string'&&s.includes('<guest>:1:')&&!Object.hasOwn(e,'stack')",
    "var e=new TypeError('x'),s=e.stack;Object.defineProperty(e,'name',{get(){throw 1}});Object.defineProperty(e,'message',{get(){throw 2}});e.stack===s&&s.startsWith('TypeError')",
    "var e=new Error(),s=e.stack;Object.freeze(e);e.stack===s",
    "var e=new Error(),s=e.stack;e.stack='custom';var d=Object.getOwnPropertyDescriptor(e,'stack');var ok=d.value==='custom'&&d.enumerable&&d.configurable&&d.writable;delete e.stack;ok&&e.stack===s",
    "var get=Object.getOwnPropertyDescriptor(Error.prototype,'stack').get;get.call(Object.create(new Error()))===undefined&&get.call(new Proxy(new Error(),{}))===undefined&&get.call({})===undefined",
    "var set=Object.getOwnPropertyDescriptor(Error.prototype,'stack').set,o=Object.create(null);set.call(o,'x');o.stack==='x'",
    "var set=Object.getOwnPropertyDescriptor(Error.prototype,'stack').set,n=0;try{set.call({},7)}catch(e){if(e instanceof TypeError)n++}try{set.call(Error.prototype,'x')}catch(e){if(e instanceof TypeError)n++}try{set.call(Object.preventExtensions({}),'x')}catch(e){if(e instanceof TypeError)n++}n===3",
    "var set=Object.getOwnPropertyDescriptor(Error.prototype,'stack').set,log='',p=new Proxy({},{getOwnPropertyDescriptor(t,k){log+='g';return undefined},defineProperty(t,k,d){log+='d';return d.value==='x'}});set.call(p,'x');log==='gd'",
    "var s='';try{null.foo}catch(e){s=e.stack}s.startsWith('TypeError')&&s.includes('<guest>:1:')",
    "var e=new AggregateError([1],'x'),s=new SuppressedError(1,2,'x');e.stack.startsWith('AggregateError')&&s.stack.startsWith('SuppressedError')",
    "var s='';try{using a={[Symbol.dispose](){throw 1}};throw 2}catch(e){s=e.stack}s.startsWith('SuppressedError')&&s.includes('<guest>:1:')",
]) {
    passes(text);
}
{
    const realm = new Realm((_line: string) => {}, "script");
    const foreign = new Realm((_line: string) => {}, "script");
    realm.defineScriptGlobal("foreignError", {
        value: {
            kind: "object",
            object: foreign.createError("Error", "foreign", { line: 7, column: 3 }),
        },
    });
    realm.defineScriptGlobal("foreignPrototype", {
        value: { kind: "object", object: foreign.getErrorPrototype("Error") },
    });
    passes(
        "var d=Object.getOwnPropertyDescriptor(Error.prototype,'stack');var s=d.get.call(foreignError);d.set.call(foreignError,'custom');s==='Error\\n    at <guest>:7:3'&&foreignError.stack==='custom'",
        realm,
    );
}
console.log("Error stack passed");
