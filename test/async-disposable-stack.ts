import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { unsupportedFailure } from "../src/runtime.js";

function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function fresh(): Realm {
    return new Realm((_line: string) => {}, "script");
}
function passes(text: string, realm = fresh()): void {
    const session = createScriptSession();
    const prepared = prepareBoundedScript({ id: "async-disposable", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind !== "ready") {
        return;
    }
    const evaluated = evaluateScript(session, prepared.record).completion;
    check(evaluated.type === "normal", "execute: " + text);
    check(drainScriptJobs(session).failures.length === 0, "jobs: " + text);
    const after = prepareBoundedScript({ id: "async-disposable-result", text: "result" }, realm);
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
    "var s=new AsyncDisposableStack();var result=AsyncDisposableStack.name==='AsyncDisposableStack'&&AsyncDisposableStack.length===0&&!s.disposed&&Reflect.ownKeys(s).length===0&&Object.prototype.toString.call(s)==='[object AsyncDisposableStack]'&&Object.getPrototypeOf(s)===AsyncDisposableStack.prototype;",
    "var p=AsyncDisposableStack.prototype,d=Object.getOwnPropertyDescriptor(AsyncDisposableStack,'prototype'),g=Object.getOwnPropertyDescriptor(globalThis,'AsyncDisposableStack'),t=Object.getOwnPropertyDescriptor(p,Symbol.toStringTag);var result=!d.writable&&!d.enumerable&&!d.configurable&&g.writable&&!g.enumerable&&g.configurable&&!t.writable&&!t.enumerable&&t.configurable&&p[Symbol.asyncDispose]===p.disposeAsync&&p.constructor===AsyncDisposableStack;",
    "var p=AsyncDisposableStack.prototype,d=Object.getOwnPropertyDescriptor(p,'disposed'),result=d.get.name==='get disposed'&&d.get.length===0&&d.set===undefined&&!d.enumerable&&d.configurable;for(var pair of [['use',1],['adopt',2],['defer',1],['move',0],['disposeAsync',0]]){var f=p[pair[0]],desc=Object.getOwnPropertyDescriptor(p,pair[0]);result=result&&f.name===pair[0]&&f.length===pair[1]&&desc.writable&&!desc.enumerable&&desc.configurable;try{new f();result=false}catch(e){result=result&&e instanceof TypeError}}",
    "var result=false,n=0;try{AsyncDisposableStack()}catch(e){if(e instanceof TypeError)n++}try{AsyncDisposableStack.call({})}catch(e){if(e instanceof TypeError)n++}result=n===2;",
    "var s=new AsyncDisposableStack(),out='',result=false,a={};a[Symbol.asyncDispose]=function(){'use strict';out+='u'+(this===a)+arguments.length;return Promise.resolve(4)};s.use(a);s.adopt(7,function(v){'use strict';out+='a'+(this===undefined)+(v===7)+arguments.length});s.defer(function(){'use strict';out+='d'+(this===undefined)+arguments.length});s.disposeAsync().then(v=>result=out==='dtrue0atruetrue1utrue0'&&v===undefined&&s.disposed);",
    "var s=new AsyncDisposableStack(),out='',result=false;s.defer(()=>out+='a');s.defer(async()=>{out+='b';await 0;out+='c'});var p=s.disposeAsync();out+='d';p.then(()=>result=out==='bdca');",
    "var s=new AsyncDisposableStack(),out='',result=false,o={get [Symbol.asyncDispose](){out+='g';return function(){out+='a'}},get [Symbol.dispose](){throw 1}};s.use(o);Object.defineProperty(o,Symbol.asyncDispose,{get(){throw 2}});s.disposeAsync().then(()=>result=out==='ga');",
    "var s=new AsyncDisposableStack(),out='',result=false,o={get [Symbol.asyncDispose](){out+='a';return null},get [Symbol.dispose](){out+='s';return function(){out+='d';return {get then(){throw 1}}}}};s.use(o);s.disposeAsync().then(()=>result=out==='asd');",
    "var s=new AsyncDisposableStack(),n=0,result=false;try{s.use({[Symbol.asyncDispose]:1,get [Symbol.dispose](){throw 1}})}catch(e){if(e instanceof TypeError)n++}try{s.use({})}catch(e){if(e instanceof TypeError)n++}try{s.use(1)}catch(e){if(e instanceof TypeError)n++}s.disposeAsync().then(()=>result=n===3);",
    "var s=new AsyncDisposableStack(),marker={},result=false;s.use({[Symbol.dispose](){throw marker}});s.disposeAsync().then(()=>{},e=>result=e===marker);",
    "var s=new AsyncDisposableStack(),a={},b={},result=false;s.defer(()=>{throw a});s.defer(()=>Promise.reject(b));s.disposeAsync().then(()=>{},e=>result=e instanceof SuppressedError&&e.error===a&&e.suppressed===b);",
    "var s=new AsyncDisposableStack(),a={},b={},result=false;s.defer(()=>{throw a});s.defer(()=>{throw b});globalThis.SuppressedError=function(){throw 7};s.disposeAsync().then(()=>{},e=>result=e.error===a&&e.suppressed===b&&!Object.getOwnPropertyDescriptor(e,'error').enumerable);",
    "var s=new AsyncDisposableStack(),out='',result=false;s.use({[Symbol.asyncDispose](){return {then(resolve){out+='t';resolve(1);resolve(2)}}}});s.defer(()=>out+='d');s.disposeAsync().then(()=>result=out==='dt');",
    "var s=new AsyncDisposableStack(),a={},result=false;s.defer(()=>{throw a});s.defer(()=>{var p=Promise.resolve();Object.defineProperty(p,'constructor',{get(){throw 7}});return p});s.disposeAsync().then(()=>{},e=>result=e instanceof SuppressedError&&e.error===a&&e.suppressed===7);",
    "var s=new AsyncDisposableStack(),out='',result=false;s.use(null);s.use(undefined);s.disposeAsync().then(()=>out+='d');Promise.resolve().then(()=>out+='p').then(()=>result=out==='pd');",
    "var s=new AsyncDisposableStack(),out='',result=false;s.disposeAsync().then(()=>out+='d');Promise.resolve().then(()=>{out+='p';result=out==='dp'});",
    "var s=new AsyncDisposableStack(),n=0,result=false;s.defer(async()=>{n++;await 0;n++});var first=s.disposeAsync(),second=s.disposeAsync();if(!s.disposed||first===second)throw 1;Promise.all([first,second]).then(v=>result=n===2&&v[0]===undefined&&v[1]===undefined);",
    "var s=new AsyncDisposableStack(),n=0,result=false;s.defer(async()=>{n++;await s.disposeAsync();n++});s.disposeAsync().then(()=>result=n===2);",
    "class S extends AsyncDisposableStack{}var s=new S(),out='',result=false;Object.freeze(s);s.defer(()=>out+='d');var moved=s.move();if(!s.disposed||moved.disposed||Object.getPrototypeOf(moved)!==AsyncDisposableStack.prototype)throw 1;Promise.all([s.disposeAsync(),moved.disposeAsync()]).then(()=>result=out==='d');",
    "var s=new AsyncDisposableStack(),result=false;s.disposeAsync();var n=0;for(var name of ['use','adopt','defer','move']){try{s[name]()}catch(e){if(e instanceof ReferenceError)n++}}result=n===4;",
    "var s=new AsyncDisposableStack(),moved,out='',result=false;s.use({get [Symbol.asyncDispose](){moved=s.move();return ()=>out+='lost'}});moved.disposeAsync().then(()=>result=out==='lost'&&s.disposed);",
    "var s=new AsyncDisposableStack(),out='',result=false;s.use({get [Symbol.asyncDispose](){s.defer(()=>out+='a');return ()=>out+='b'}});s.disposeAsync().then(()=>result=out==='ba');",
    "var result=false,n=0,p=AsyncDisposableStack.prototype;for(var name of ['use','adopt','defer','move']){try{p[name].call(new DisposableStack())}catch(e){if(e instanceof TypeError)n++}}p.disposeAsync.call(new DisposableStack()).then(()=>{},e=>result=n===4&&e instanceof TypeError);",
    "var result=false,n=0,p=AsyncDisposableStack.prototype;try{Object.getOwnPropertyDescriptor(p,'disposed').get.call(p)}catch(e){if(e instanceof TypeError)n++}p.disposeAsync.call(null).then(()=>{},e=>result=n===1&&e instanceof TypeError);",
]) {
    passes(text);
}
{
    const realm = fresh(),
        foreign = fresh();
    const constructor = foreign.globalObject.getOwnProperty("AsyncDisposableStack");
    check(constructor !== undefined && constructor.kind === "data", "foreign constructor");
    if (constructor !== undefined && constructor.kind === "data") {
        realm.defineScriptGlobal("ForeignStack", { value: constructor.value });
    }
    realm.defineScriptGlobal("foreignPromisePrototype", {
        value: { kind: "object", object: foreign.promisePrototype },
    });
    realm.defineScriptGlobal("foreignErrorPrototype", {
        value: { kind: "object", object: foreign.getErrorPrototype("SuppressedError") },
    });
    passes(
        "var s=new AsyncDisposableStack(),result=false;s.defer(()=>{throw 1});s.defer(()=>{throw 2});var moved=ForeignStack.prototype.move.call(s);var p=moved.disposeAsync();if(Object.getPrototypeOf(moved)!==ForeignStack.prototype||Object.getPrototypeOf(p)!==foreignPromisePrototype)throw 1;p.then(()=>{},e=>result=Object.getPrototypeOf(e)===foreignErrorPrototype&&e.error===1&&e.suppressed===2);",
        realm,
    );
}
for (const afterAwait of [false, true]) {
    const realm = fresh();
    const stop = realm.createBuiltin("stop", 0, (_receiver, _args, _active, loc) =>
        unsupportedFailure("runtime.weak-symbol-key", "TypeError", "test stop", loc),
    );
    realm.defineScriptGlobal("stop", { value: { kind: "object", object: stop } });
    const source =
        "var s=new AsyncDisposableStack(),out='';s.defer(()=>out+='bad');s.defer(" +
        (afterAwait ? "async()=>{await 0;stop()}" : "()=>stop()") +
        ");try{s.disposeAsync().catch(()=>out+='caught')}catch(e){out+='caught'}";
    const prepared = prepareBoundedScript({ id: "async-disposal-stop", text: source }, realm);
    check(prepared.kind === "ready", "stop prepares");
    if (prepared.kind === "ready") {
        const session = createScriptSession();
        const result = evaluateScript(session, prepared.record).completion;
        const failures = drainScriptJobs(session).failures;
        check(
            afterAwait
                ? result.type === "normal" && failures.length === 1
                : result.type === "throw" && result.origin.kind === "unsupported-operation",
            "fatal stop is not a promise rejection",
        );
    }
    passes("var result=out===''&&s.disposed;", realm);
}
console.log("AsyncDisposableStack passed");
