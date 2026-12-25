import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";

function negative(text: string, strict: boolean): void {
    let effects = 0;
    const unit = {
        id: "loop-context",
        text: (strict ? "'use strict';" : "") + "console.log('must not run');" + text,
    };
    const prepared = prepareBoundedScript(
        unit,
        new Realm((_line: string) => {
            effects++;
        }, "script"),
    );
    check(
        prepared.kind === "blocked" &&
            prepared.rejection.kind === "syntax-error" &&
            prepared.rejection.ruleCode === "control-flow",
        "certified: " + unit.text,
    );
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
for (const loop of [
    "for await(x of[]){}",
    "for await(var x of[]){}",
    "for await(const x of[]){}",
    "for await([x] of[]){}",
    "for await({x} of[]){}",
]) {
    for (const context of [
        "E",
        "function f(){E}",
        "function* f(){E}",
        "()=>{E}",
        "({m(){E}});",
        "class C{static{E}}",
        "async function f(){function g(){E}}",
    ]) {
        negative(context.replace("E", loop), false);
        negative(context.replace("E", loop), true);
    }
}
for (const loop of [
    "for await(x in{}){}",
    "for await(var x in{}){}",
    "for await(const x in{}){}",
    "for await(;;){}",
    "for await(var x=0;x<1;x++){}",
    "for await(let x=0;x<1;x++){}",
    "for await(let.x of[]){}",
]) {
    negative("async function f(){" + loop + "}", false);
    if (!loop.includes("let.x")) {
        negative("async function f(){" + loop + "}", true);
    }
}
negative("for(async of[]){}", false);
negative("for(async of[]){}", true);
negative("for(let.x of[]){}", false);
for (const invalid of [
    "for await(x of[]){}",
    "async function f(){for await(;;){}}",
    "for(async of[]){}",
]) {
    for (const other of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "let q;let q;import.source(class { accessor x = 'combined-scope-veto' });",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [invalid + other, other + invalid]) {
            const prepared = prepareBoundedScript(
                { id: "loop-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
                "whole-source veto: " + text,
            );
        }
    }
}
for (const text of [
    "var async;for((async) of[2]){}async===2",
    "var async;for(\\u0061sync of[2]){}async===2",
    "var async={};for(async.x of[2]){}async.x===2",
    "for(var async of[2]){}async===2",
    "var async;for(async in{x:1}){}async==='x'",
    "var let={};for(let.x in{x:1}){}let.x==='x'",
    "var let;for((let) of[2]){}let===2",
    "var let;for(l\\u0065t of[2]){}let===2",
]) {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "loop-valid", text }, realm);
    check(prepared.kind === "ready", "valid: " + text);
    if (prepared.kind !== "ready") {
        continue;
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "value: " + text,
    );
}
for (const source of [
    "async function f(){var async;for await(async of[1,2])out+=async;}f();",
    "async function f(){for await(const x of[1,2])out+=x;}f();",
    "async function* f(){for await(const x of[1,2])yield x;}async function g(){for await(const x of f())out+=x;}g();",
]) {
    const realm = new Realm((_line: string) => {}, "script"),
        session = createScriptSession();
    const prepared = prepareBoundedScript(
        { id: "loop-async", text: "var out='';" + source },
        realm,
    );
    check(prepared.kind === "ready", "valid async");
    if (prepared.kind !== "ready") {
        continue;
    }
    check(evaluateScript(session, prepared.record).completion.type === "normal", "async launch");
    const drained = drainScriptJobs(session);
    check(!drained.fatal && drained.failures.length === 0, "async jobs");
    const out = realm.globalObject.getOwnProperty("out");
    check(
        out?.kind === "data" && out.value.kind === "string" && out.value.value === "12",
        "async loop results",
    );
}
console.log("Loop context certification passed");
