import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";

function execute(text: string): void {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "for-in-init", text }, realm);
    check(prepared.kind === "ready", "prepared: " + text);
    if (prepared.kind !== "ready") {
        return;
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "result: " + text,
    );
}
for (const text of [
    "var count=0;for(var x=++count in null)count+=10;x===1&&count===1",
    "var count=0;for(var x=++count in undefined)count+=10;x===1&&count===1",
    "var seen='';for(var x=(seen+='i',7) in (seen+=x,{a:1,b:2}))seen+=x;seen==='i7ab'&&x==='b'",
    "var seen='';Object.defineProperty(this,'x',{set(v){seen+=v},configurable:true});eval(\"for(var x='i' in(seen+='s',{a:1}))seen+='b'\");seen==='isab'",
    "var seen='';try{for(var x=(()=>{throw 9})() in(seen+='s',{}))seen+='b'}catch(e){seen+=e}seen==='9'",
    "var seen='';Object.defineProperty(this,'x',{set(v){throw 8},configurable:true});try{eval(\"for(var x=1 in(seen+='s',{}))seen+='b'\")}catch(e){seen+=e}seen==='8'",
    "var name;for(var f=function(){} in(name=f.name,{})){}name==='f'",
    "var name;for(var f=()=>0 in(name=f.name,{})){}name==='f'",
    "var name;for(var C=class{} in(name=C.name,{})){}name==='C'",
    "var seen;try{throw 2}catch(x){for(var x=7 in(seen=x,{})){}seen+=x}seen===14&&x===undefined",
    "function f(){var n=0;outer:for(var x=++n in{a:1,b:2}){for(var y=++n in{c:1})continue outer}return n===3&&x==='b'&&y==='c'}f()",
    "function* f(){for(var x=7 in{}){}return x}var i=f(),r=i.next();r.done&&r.value===7",
    "function* f(){for(var x=yield 1 in{}){}return x}var i=f(),a=i.next(),b=i.next(7);a.value===1&&!a.done&&b.done&&b.value===7",
    "function* f(){for(var x=yield in{}){}return x}var i=f(),a=i.next(),b=i.next(7);a.value===undefined&&!a.done&&b.done&&b.value===7",
    "function* g(){yield 1;return 7}function* f(){for(var x=yield* g() in{}){}return x}var i=f(),a=i.next(),b=i.next();a.value===1&&!a.done&&b.done&&b.value===7",
    "function* f(){for(var x=yield 1 in yield x){yield x}return x}var i=f(),a=i.next(),b=i.next(7),c=i.next({a:1}),d=i.next();a.value===1&&b.value===7&&c.value==='a'&&!c.done&&d.done&&d.value==='a'",
    "var seen='';function* f(){try{for(var x=yield 1 in(seen+='s',{}))seen+='b'}finally{seen+='f'}}var i=f();i.next();var r=i.return(9);r.done&&r.value===9&&seen==='f'",
    "var seen='';function* f(){try{for(var x=yield 1 in(seen+='s',{}))seen+='b'}catch(e){seen+=e}}var i=f();i.next();var r=i.throw(9);r.done&&seen==='9'",
    "var n=0;function* f(){for(var x=(n++,yield 1) in{a:1,b:2}){yield x}return n}var i=f();i.next();var a=i.next(7),b=i.next(),c=i.next();a.value==='a'&&b.value==='b'&&c.done&&c.value===1",
    "var n=0;function* f(){outer:for(var x=++n in{a:1,b:2}){yield x;continue outer}return n}var i=f();i.next();i.next();var r=i.next();r.done&&r.value===1",
    "eval('for(var x=4 in{}){}');x===4",
    "function f(){'use strict';try{eval('for(var x=4 in{}){}')}catch(e){return e instanceof SyntaxError}}f()",
]) {
    execute(text);
}
for (const context of [
    "'use strict';E",
    "function f(){'use strict';E}",
    "class C{m(){E}}",
    "class C{static{E}}",
    "class C{x=()=>{E}}",
    "function f(){'use strict';return()=>{E}}",
]) {
    const text = context.replace("E", "for(var x=1 in{}){}");
    let effects = 0;
    const realm = new Realm((_line: string) => {
        effects++;
    }, "script");
    const prepared = prepareBoundedScript({ id: "strict-for-in", text }, realm);
    check(
        prepared.kind === "blocked" &&
            prepared.rejection.kind === "syntax-error" &&
            prepared.rejection.ruleCode === "grammar-syntax",
        "strict initializer: " + text,
    );
    check(effects === 0, "parse-only");
    const publicPlan = parseBoundedScriptDeclarationPlan({ id: "public-for-in", text });
    check(
        publicPlan.kind === "blocked" && publicPlan.rejection.kind === "unsupported-syntax",
        "public plan",
    );
}
for (const other of [
    "import.source(class { accessor x = 'x' });",
    "import.source(class { accessor x = 'veto' });",
    "import.source(class { accessor x = 'uncovered-expression' });",
    "let q;let q;",
]) {
    for (const text of [
        "'use strict';for(var x=1 in{}){}" + other,
        "'use strict';" + other + "for(var x=1 in{}){}",
    ]) {
        const prepared = prepareBoundedScript(
            { id: "for-in-veto", text },
            new Realm((_line: string) => {}, "script"),
        );
        if (other === "let q;let q;") {
            check(
                prepared.kind === "blocked" &&
                    prepared.rejection.kind === "syntax-error" &&
                    prepared.rejection.ruleCode === "declaration-conflict",
                "independent declaration conflict",
            );
        } else {
            check(
                prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
                "complete-source veto",
            );
        }
    }
}
for (const source of [
    "async function f(){for(var x=await 7 in{}){}out+=x}f();",
    "async function f(){for(var x=await 7 in await {a:1,b:2})out+=x}f();",
    "async function* f(){for(var x=await 7 in{a:1,b:2})yield x}async function g(){for await(var x of f())out+=x}g();",
]) {
    const realm = new Realm((_line: string) => {}, "script"),
        session = createScriptSession();
    const prepared = prepareBoundedScript(
        { id: "async-for-in", text: "var out='';" + source },
        realm,
    );
    check(prepared.kind === "ready", "async preparation");
    if (prepared.kind !== "ready") {
        continue;
    }
    check(evaluateScript(session, prepared.record).completion.type === "normal", "async launch");
    const drained = drainScriptJobs(session);
    check(!drained.fatal && drained.failures.length === 0, "async completion");
    const out = realm.globalObject.getOwnProperty("out");
    check(
        out?.kind === "data" &&
            out.value.kind === "string" &&
            out.value.value === (source.includes("in{}") ? "7" : "ab"),
        "async result",
    );
}
console.log("For-in initializers passed");
