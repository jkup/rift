import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { unsupportedFailure } from "../src/runtime.js";

function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function passes(source: string): void {
    const realm = new Realm((_line: string) => {}, "script"),
        session = createScriptSession();
    const text =
        "var out='',result=false;function r(n){return {[Symbol.dispose](){out+=n}}}" + source;
    const prepared = prepareBoundedScript({ id: "resources", text }, realm);
    check(prepared.kind === "ready", "prepare: " + source);
    if (prepared.kind !== "ready") {
        return;
    }
    const evaluated = evaluateScript(session, prepared.record).completion;
    check(evaluated.type === "normal", "execute: " + source);
    check(drainScriptJobs(session).failures.length === 0, "jobs: " + source);
    const after = prepareBoundedScript({ id: "resource-result", text: "result" }, realm);
    if (after.kind !== "ready") {
        throw new Error("result prepares");
    }
    const result = evaluateScript(session, after.record).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "value: " + source,
    );
}

for (const source of [
    "{using a=r('a'),b=r('b');out+='x'}result=out==='xba';",
    "{using a=r('a');{using b=r('b');out+='x'}out+='y'}result=out==='xbya';",
    "function f(){using a=r('a');return 7}result=f()===7&&out==='a';",
    "class C{static{using a=r('a');out+='s'}}result=out==='sa';",
    "function C(){using a=r('a');this.x=2}result=new C().x===2&&out==='a';",
    "class B{}class C extends B{constructor(){using a=r('a');super();this.x=3}}result=new C().x===3&&out==='a';",
    "var e={};try{{using a=r('a');throw e}}catch(x){result=x===e&&out==='a'}",
    "try{{using a=r('a'),b={get [Symbol.dispose](){out+='g';throw 7}};out+='bad'}}catch(e){result=e===7&&out==='ga'}",
    "{using a={get [Symbol.dispose](){try{a}catch(e){out+=e instanceof ReferenceError}return function(){out+='d'}}};try{a=0}catch(e){out+=e instanceof TypeError}}result=out==='truetrued';",
    "var o=r('a');{using a=o;o[Symbol.dispose]=()=>out+='bad'}result=out==='a';",
    "Function.prototype[Symbol.dispose]=function(){out+=this.name};{using named=function(){},arrow=()=>0,Class=class{}}result=out==='Classarrownamed';",
    "function f(){using a=r('a');try{return 3}finally{out+='f'}}result=f()===3&&out==='fa';",
    "function f(){try{using a=r('a');return 3}finally{out+='f'}}result=f()===3&&out==='af';",
    "outer:{using a=r('a');{using b=r('b');break outer}}result=out==='ba';",
    "for(var i=0;i<3;i++){using a=r(String(i));if(i<2)continue;break}result=out==='012';",
    "for(using a=r('a');out.length<2;){out+='x';continue}result=out==='xxa';",
    "for(using a=r('a'),b=r('b');false;){}result=out==='ba';",
    "for(using of=r('a');;)break;result=out==='a';",
    "var using,of=[[9],[8],[7]];for(using of of[0,1,2])out+=using;result=out==='7';",
    "for(using a of [r('a'),r('b')]){out+='x';continue}result=out==='xaxb';",
    "var iterable={[Symbol.iterator](){return{next(){return{value:r('d'),done:false}},return(){out+='c';return{}}}}};for(using a of iterable){out+='b';break}result=out==='bdc';",
    "var iterable={[Symbol.iterator](){return{next(){return{value:{[Symbol.dispose](){out+='d';throw 7}},done:false}},return(){out+='c';throw 8}}}};try{for(using a of iterable){break}}catch(e){result=e===7&&out==='dc'}",
    "function* f(){using a=r('a');yield 1;using b=r('b');yield 2}var g=f();g.next();out+='x';g.next();out+='y';var end=g.return(8);result=end.done&&end.value===8&&out==='xyba';",
    "function* f(){try{using a=r('a');yield 1}finally{out+='f'}}var g=f();g.next();g.return(8);result=out==='af';",
    "function* f(){using a=yield 1;yield 2}var g=f();g.next();g.next(r('a'));g.return();result=out==='a';",
    "function* f(){for(using a of [r('a'),r('b')]){yield 1}}var g=f();g.next();g.next();g.return();result=out==='ab';",
    "var b={},a={};try{using x={[Symbol.dispose](){throw a}};throw b}catch(e){result=e instanceof SuppressedError&&e.error===a&&e.suppressed===b}",
    "var a={},b={};try{using x={[Symbol.dispose](){throw a}},y={[Symbol.dispose](){throw b}}}catch(e){result=e instanceof SuppressedError&&e.error===a&&e.suppressed===b}",
    "var o={x:r('d')};with(o){using a=x;eval('out+=typeof a')}result=out==='objectd';",
    "eval('{using a=r(\"a\");out+=\"e\"}');result=out==='ea';",
    "var using={};result=(using instanceof Object)&&('x' in using)===false;",
    "async function f(){await using a={[Symbol.asyncDispose]:async function(){out+='a';await 0;out+='b'}};out+='x';return 7}f().then(v=>result=v===7&&out==='xayb');out+='y';",
    "async function f(){using a=r('a');await using b={[Symbol.asyncDispose]:async function(){out+='b';await 0;out+='c'}};return 4}f().then(v=>result=v===4&&out==='bca');",
    "async function f(){await using a=null;out+='a'}f().then(()=>result=out==='ab');out+='b';",
    "async function f(){await using a={[Symbol.dispose](){out+='a';return{then(){out+='bad'}}}}}f().then(()=>result=out==='a');",
    "async function f(){await using a=await Promise.resolve(r('a'));return 9}f().then(v=>result=v===9&&out==='a');",
    "async function f(){for(await using a of [r('a'),r('b')]){out+='x';continue}}f().then(()=>result=out==='xaxb');",
    "async function f(){for await(await using a of [r('a'),r('b')]){out+='x';break}}f().then(()=>result=out==='xa');",
    "async function f(){for(await using a=r('a');out.length<2;){out+='x';continue}}f().then(()=>result=out==='xxa');",
    "var e={};async function f(){try{await using a={[Symbol.asyncDispose](){return Promise.reject(e)}};return 3}finally{out+='f'}}f().then(()=>{},x=>result=x===e&&out==='f');",
    "var a={},b={};async function f(){await using x={[Symbol.asyncDispose](){return Promise.reject(a)}};throw b}f().then(()=>{},e=>result=e instanceof SuppressedError&&e.error===a&&e.suppressed===b);",
    "var e={};async function f(){using a=r('a');await using b={[Symbol.asyncDispose](){return Object.defineProperty(Promise.resolve(), 'constructor',{get(){throw e}})}}}f().then(()=>{},x=>result=x===e&&out==='a');",
    "async function* f(){await using a=r('a');yield 1}var g=f();g.next().then(()=>g.return(7)).then(v=>result=v.done&&v.value===7&&out==='a');",
    "async function f(){var iterable={[Symbol.asyncIterator](){return{next(){return Promise.resolve({value:r('d'),done:false})},return(){out+='c';return Promise.resolve({})}}}};for await(await using a of iterable){out+='b';break}}f().then(()=>result=out==='bdc');",
]) {
    passes(source);
}

for (const text of [
    "using x=null;",
    "eval('using x=null;')",
    "{using x;}",
    "{using let=null;}",
    "{using x=null,x=null;}",
    "if(true)using x=null;",
    "label:using x=null;",
    "switch(0){case 0:using x=null;}",
    "switch(0){default:using x=null;}",
    "{await using x=null;}",
    "function f(){await using x=null;}",
    "class C{static{await using x=null;}}",
    "for(using x in {}){}",
    "{using x=null,{}=null;}",
    "{using []=null;}",
    "{using {}=null;}",
    "async function f(){await using x=null;let x;}",
]) {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "resource-negative", text }, realm);
    if (text.startsWith("eval")) {
        check(prepared.kind === "ready", "eval prepares");
        if (prepared.kind === "ready") {
            const result = evaluateScript(createScriptSession(), prepared.record).completion;
            check(
                result.type === "throw" && result.diagnostic.name === "SyntaxError",
                "eval rejects resource declaration",
            );
        }
    } else {
        check(
            prepared.kind === "conflict" ||
                (prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error"),
            "syntax: " + text,
        );
    }
}
for (const asynchronous of [false, true]) {
    const realm = new Realm((_line: string) => {}, "script"),
        session = createScriptSession();
    const stop = realm.createBuiltin("stop", 0, (_receiver, _args, _context, loc) =>
        unsupportedFailure("runtime.dynamic-function-source", "SyntaxError", "stop", loc),
    );
    realm.defineScriptGlobal("stop", { value: { kind: "object", object: stop } });
    const text = asynchronous
        ? "var out='';async function f(){using a={[Symbol.dispose](){out+='bad'}};await using b={[Symbol.asyncDispose]:async()=>{await 0;stop()}}}f().catch(()=>out+='caught');"
        : "var out='';try{using a={[Symbol.dispose](){out+='bad'}},b={[Symbol.dispose](){stop()}}}catch(e){out+='caught'}";
    const prepared = prepareBoundedScript({ id: "fatal-resource", text }, realm);
    check(prepared.kind === "ready", "fatal prepares");
    if (prepared.kind !== "ready") {
        continue;
    }
    const evaluated = evaluateScript(session, prepared.record).completion;
    const jobs = drainScriptJobs(session);
    check(
        asynchronous
            ? jobs.fatal
            : evaluated.type === "throw" && evaluated.origin.kind === "unsupported-operation",
        "fatal remains fatal",
    );
    const after = prepareBoundedScript({ id: "fatal-state", text: "out" }, realm);
    if (after.kind !== "ready") {
        throw new Error("fatal state prepares");
    }
    const result = evaluateScript(session, after.record).completion;
    check(
        result.type === "normal" && result.value.kind === "string" && result.value.value === "",
        "fatal stops cleanup",
    );
}
console.log("Resource declarations passed");
