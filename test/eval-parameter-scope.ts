import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
function execute(text: string): void {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "eval-parameter-scope", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind !== "ready") {
        return;
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "value: " + text,
    );
}
for (const parameters of [
    "a=eval('var a=42')",
    "a=eval('function a(){}')",
    "a=eval('var b=42'),b",
    "a=eval('var rest=42'),...rest",
    "a=eval('var arguments=42')",
    "{a=eval('var a=42')}={}",
    "[a=eval('var a=42')]=[]",
    "{[eval('var a=42')]:a}={}",
    "a=eval(\"eval('var a=42')\")",
]) {
    for (const form of [
        "function f(P){body++}",
        "var f=function(P){body++};",
        "function* f(P){body++}",
        "var f=function*(P){body++};",
        "var o={m(P){body++}},f=o.m;",
        "var o={*m(P){body++}},f=o.m;",
    ]) {
        const source = form.replace("P", parameters);
        execute(
            "var body=0,caught=false;" +
                source +
                "try{f()}catch(e){caught=e instanceof SyntaxError}caught&&body===0",
        );
    }
}
for (const parameters of [
    "a=eval('var a=42')",
    "a=eval('function a(){}')",
    "a=eval('var b=42'),b",
    "{a=eval('var a=42')}={}",
]) {
    execute(
        "var body=0,caught=false;var f=(" +
            parameters +
            ")=>{body++};try{f()}catch(e){caught=e instanceof SyntaxError}caught&&body===0",
    );
}
for (const text of [
    "function f(a=eval('var q=7;q')){return a===7&&q===7}f()&&typeof q==='undefined'",
    "function f(a=eval('var q=1'),read=()=>q){var q=2;return read()===1&&q===2}f()",
    "function f(a=eval('var q=1'),read=()=>q){eval('var q=2');return read()===1&&q===2}f()",
    "function f(a=eval('var q=1'),read=()=>q){let q=2;return read()===1&&q===2}f()",
    "function f(a=eval('var q=1'),read=()=>typeof q){return delete q&&read()==='undefined'}f()",
    "function f(a=eval('var q=1'),b=q){return b===1}f()",
    "function f(a=eval('let a=7;a')){return a===7}f()",
    "function f(a=eval(\"'use strict';var a=7;a\")){return a===7}f()",
    "function outer(){'use strict';return function(a=eval('var a=7;a')){return a===7}}outer()()",
    "class C{m(a=eval('var a=7;a')){return a===7}}new C().m()",
    "class C{constructor(a=eval('var a=7;a')){this.a=a}}new C().a===7",
    "function f(a=(()=>eval('var a=7;a'))()){return a===7}f()",
    "var f=(a=eval('var arguments=7'))=>arguments;f()===7",
    "function f(a=eval('var q=1'),b=()=>q){return [b,()=>q]}var x=f(),y=f();x[0]()===1&&y[1]()===1",
    "function f(a=eval('var a=42')){return a}f(9)===9",
    "var f=Function('a=eval(\"var a=42\")','return a'),caught=false;try{f()}catch(e){caught=e instanceof SyntaxError}caught",
]) {
    execute(text);
}
for (const form of [
    "async function f(P){body++}",
    "var f=async(P)=>{body++};",
    "var o={async m(P){body++}},f=o.m;",
    "async function* f(P){body++}",
    "var o={async *m(P){body++}},f=o.m;",
]) {
    const realm = new Realm((_line: string) => {}, "script"),
        session = createScriptSession();
    const source = form.replace("P", "a=eval('var a=42')");
    const isGenerator = form.includes("*");
    const ending = isGenerator
        ? "try{f()}catch(e){caught=e instanceof SyntaxError}"
        : "f().catch(e=>{caught=e instanceof SyntaxError});";
    const prepared = prepareBoundedScript(
        { id: "async-eval-parameter", text: "var body=0,caught=false;" + source + ending },
        realm,
    );
    check(prepared.kind === "ready", "async prepare");
    if (prepared.kind !== "ready") {
        continue;
    }
    check(evaluateScript(session, prepared.record).completion.type === "normal", "async launch");
    const drained = drainScriptJobs(session);
    check(!drained.fatal && drained.failures.length === 0, "async jobs");
    const caught = realm.globalObject.getOwnProperty("caught"),
        body = realm.globalObject.getOwnProperty("body");
    check(
        caught?.kind === "data" && caught.value.kind === "boolean" && caught.value.value,
        "async SyntaxError",
    );
    check(
        body?.kind === "data" && body.value.kind === "number" && body.value.value === 0,
        "async body not evaluated",
    );
}
console.log("Eval parameter scope passed");
