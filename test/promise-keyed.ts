import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function passes(text: string): void {
    const realm = new Realm((_line: string) => {}, "script");
    const session = createScriptSession();
    const prepared = prepareBoundedScript({ id: "promise-keyed", text }, realm);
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
    "var result=false,s=Symbol(),o={a:Promise.resolve(1),[s]:2,['__proto__']:3};Promise.allKeyed(o).then(r=>result=Object.getPrototypeOf(r)===null&&r.a===1&&r[s]===2&&r.__proto__===3&&Reflect.ownKeys(r).join===Array.prototype.join);",
    "var result=false;Promise.allSettledKeyed({a:Promise.resolve(1),b:Promise.reject(2)}).then(r=>result=Object.getPrototypeOf(r)===null&&Object.getPrototypeOf(r.a)===Object.prototype&&r.a.status==='fulfilled'&&r.a.value===1&&r.b.status==='rejected'&&r.b.reason===2);",
    "var result=false,n=0,seen;function C(executor){executor(r=>{n++;seen=r},()=>{})}C.resolve=x=>({then(f,r){f(x);f(99);r(88)}});Promise.allSettledKeyed.call(C,{a:1,b:2});result=n===1&&seen.a.value===1&&seen.b.value===2;",
    "var result=false,n=0,seen;function C(executor){executor(r=>{n++;seen=r},()=>{})}C.resolve=x=>({then(f){f(x);f(99)}});Promise.allKeyed.call(C,{a:1,b:2});result=n===1&&seen.a===1&&seen.b===2;",
    "var result=false,seen;function C(executor){executor(r=>seen=r,()=>{})}C.resolve=x=>({then(f,r){r(x);f(99)}});Promise.allSettledKeyed.call(C,{a:1});result=seen.a.reason===1&&seen.a.status==='rejected';",
    "var result=false,log='';class P extends Promise{static get resolve(){log+='r';return function(x){log+='v';return Promise.resolve(x)}}}var o={get a(){log+='a';delete this.b;this.c=3;return 1},b:2};var p=P.allKeyed(o);p.then(r=>result=p instanceof P&&log==='rav'&&Reflect.ownKeys(r).join(',')==='a');",
    "var result=false,log='';class P extends Promise{static get resolve(){log+='r';return Promise.resolve}}P.allKeyed(null).then(()=>{},e=>result=log==='r'&&e instanceof TypeError);",
    "var result=false,n=0;function C(executor){executor(()=>{throw 7},e=>{n=e})}C.resolve=x=>Promise.resolve(x);Promise.allKeyed.call(C,{});result=n===7;",
    "var result=false,log='';var o=Object.create({inherited:1});Object.defineProperty(o,'hidden',{value:2});o.a=3;Promise.allKeyed(o).then(r=>result=Reflect.ownKeys(r).join(',')==='a'&&r.a===3);",
    "var result=false,release;var a=new Promise(r=>release=r);var p=Promise.allKeyed({first:a,second:Promise.resolve(2)});release(1);p.then(r=>result=Reflect.ownKeys(r).join(',')==='first,second'&&r.first===1&&r.second===2);",
    "var result=false;Promise.allKeyed({then:1}).then(r=>result=r.then===1&&Object.getPrototypeOf(r)===null);",
]) {
    passes(text);
}
console.log("Keyed promises passed");
