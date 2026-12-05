import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
function passes(text: string, followup = ""): void {
    const realm = new Realm((_line: string) => {}, "script");
    const session = createScriptSession();
    const prepared = prepareBoundedScript({ id: "with-valid", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind !== "ready") {
        return;
    }
    let result = evaluateScript(session, prepared.record).completion;
    check(result.type === "normal", "execute: " + text);
    if (followup !== "") {
        const jobs = drainScriptJobs(session);
        check(jobs.failures.length === 0, "async jobs: " + text);
        const after = prepareBoundedScript({ id: "with-followup", text: followup }, realm);
        check(after.kind === "ready", "followup prepares");
        if (after.kind !== "ready") {
            return;
        }
        result = evaluateScript(session, after.record).completion;
    }
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "value: " + text,
    );
}
for (const text of [
    "var o={x:1};with(o){x=2}o.x===2",
    "var x=3,o={x:1};with(o){let x=2;x++}x===3&&o.x===1",
    "var o={x:1};with(o){var x=2}o.x===2&&x===undefined",
    "var o={};with(o){var x=2}x===2&&!('x' in o)",
    "var x=3,o={x:1};with(o){delete x}x===3&&!('x' in o)",
    "var x=3;with({x:1}){with({x:2}){x===2}}",
    "with('abc'){length===3}",
    "var n=0;for(var x of [null,undefined]){try{with(x){n=99}}catch(e){if(e instanceof TypeError)n++}}n===2",
    "var o={};Object.defineProperty(o,'x',{value:2});with(o){x=3}o.x===2",
    "var o={x:1},f;with(o){f=function(){'use strict';x=2}}Object.defineProperty(o,'x',{writable:false});var ok=false;try{f()}catch(e){ok=e instanceof TypeError}ok",
    "var o={x:1};with(o){x=(delete o.x,3)}o.x===3",
    "var o={m(){return this===o}};with(o){m()&&m?.()&&m``}",
    "var o={x:1},f;with(o){f=()=>x}o.x=4;f()===4",
    "var x=8,o={x:1},f;with(o){f=()=>x}delete o.x;f()===8",
    "var o={x:1},f;with(o){f=function(){'use strict';return x}}f()===1",
    "var f,o={x:1};with(o){f=function(){'use strict';return x}}Object.defineProperty(o,Symbol.unscopables,{get(){delete o.x;return {}}});var ok=false;try{f()}catch(e){ok=e instanceof ReferenceError}ok",
    "var o={x:1},f;with(o){f=function(){'use strict';x=(delete o.x,3)}}var ok=false;try{f()}catch(e){ok=e instanceof ReferenceError}ok",
    "var o={x:1};with(o){eval('var x=3')}o.x===3&&x===undefined",
    "var x=1,o={x:2};with(o){eval('function x(){return 3}')}typeof x==='function'&&x()===3&&o.x===2",
    "var o={x:1};with(o){eval('let x=3;x')}o.x===1",
    "var log=[],p=new Proxy({},{has(t,k){log.push(k);return false}});with(p){eval('var y;function z(){}')}log.join(',')==='eval'&&y===undefined&&typeof z==='function'",
    "var outer={x:1};function C(){with({x:2}){return [this===outer,new.target]}}C.call(outer)[0]&&new C()[1]===C",
    "with({}){function f(){return 3}}f()===3",
    "var x=1;try{with({x:2}){throw 7}}catch(e){}x===1",
    "var x=1;outer:{with({x:2}){break outer}}x===1",
    "var x=1,n=0;for(var i=0;i<2;i++){with({x:2}){n+=x;continue}}x===1&&n===4",
    "function f(){with({x:2}){return x}}f()===2",
    "eval('1;with({}){}')===undefined",
    "eval('1;outer:{with({}){break outer}}')===undefined",
    "var x=9,o={x:2,[Symbol.unscopables]:{x:true}};with(o){x===9}",
    "var x=9,o={x:2,[Symbol.unscopables]:{x:0}};with(o){x===2}",
    "var x=9,o={x:2,[Symbol.unscopables]:true};with(o){x===2}",
    "var o={x:2,get [Symbol.unscopables](){delete this.x;return {}}};with(o){x===undefined}",
    "var x=9,o={x:2,[Symbol.unscopables]:Object.create({x:true})};with(o){x===9}",
    "var x=9,o={x:2},f;with(o){f=()=>x}o[Symbol.unscopables]={x:true};f()===9",
    "var values=7;with([]){values===7}",
    "var log=[],p=new Proxy({x:1},{has(t,k){log.push('has:'+k);return k in t},get(t,k,r){log.push('get:'+(k===Symbol.unscopables?'U':k));return Reflect.get(t,k,r)}});function f(){with(p){return x}}f()===1&&log.join(',')==='has:x,get:U,has:x,get:x'",
    "var marker={},o={get [Symbol.unscopables](){throw marker},x:1};function f(){with(o){return x}}var ok=false;try{f()}catch(e){ok=e===marker}ok",
    "var marker={},o={x:1,[Symbol.unscopables]:{get x(){throw marker}}};function f(){with(o){return x}}var ok=false;try{f()}catch(e){ok=e===marker}ok",
    "var marker={},p=new Proxy({x:1},{deleteProperty(t,k){throw marker}}),ok=false;try{with(p){delete x}}catch(e){ok=e===marker}ok",
    "var let=2,x=0;with({})let\nx=1;x===1",
    "var let=2,x=0;with({})let\n{x=1}x===1",
    "var x=1,o={x:2};function* f(){with(o){yield x;yield x}return x}var g=f(),a=g.next().value;o.x=3;var b=g.next().value,c=g.next().value;a===2&&b===3&&c===1",
    "function* f(){with(yield 1){return x}}var g=f();g.next().value===1&&g.next({x:2}).value===2",
    "var x=1;function* f(){try{with({x:2}){yield x}}finally{return x}}var g=f();g.next().value===2&&g.return(3).value===1",
    "function* f(){with({x:2}){try{yield x}finally{yield x}}}var g=f();g.next().value===2&&g.return(3).value===2&&g.next().value===3",
]) {
    passes(text);
}
passes(
    "var result=false,x=1;async function f(){with(await Promise.resolve({x:2})){await 0;return x}}f().then(v=>result=v===2&&x===1);",
    "result",
);
passes(
    "var result=false,x=1;async function* f(){with(await Promise.resolve({x:2})){yield x;await 0;yield x}return x}var g=f();g.next().then(a=>g.next().then(b=>g.next().then(c=>{result=a.value===2&&b.value===2&&c.value===1})));",
    "result",
);
for (const text of [
    "'use strict';with({}){}",
    "function f(){'use strict';with({}){}}",
    "class C{m(){with({}){}}}",
    "with({}) let x;",
    "with({}) let\n[x]=[];",
    "with({}) const x=1;",
    "with({}) function f(){}",
    "with({}) label:function f(){}",
]) {
    let effects = 0;
    const realm = new Realm((_line: string) => {
        effects++;
    }, "script");
    const prepared = prepareBoundedScript({ id: "with-invalid", text }, realm);
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error",
        "syntax: " + text,
    );
    check(effects === 0, "no early-error effects");
}
console.log("With statements passed");
