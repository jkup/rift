import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function negative(source: string): void {
    for (const strict of [false, true]) {
        const text = (strict ? "'use strict';" : "") + "console.log('must not run');" + source;
        let effects = 0;
        const prepared = prepareBoundedScript(
            { id: "object-grammar", text },
            new Realm((_line: string) => {
                effects++;
            }, "script"),
        );
        check(
            prepared.kind === "blocked" &&
                prepared.rejection.kind === "syntax-error" &&
                prepared.rejection.ruleCode === "grammar-syntax",
            "certified: " + text,
        );
        check(effects === 0, "no effects");
        const plan = parseBoundedScriptDeclarationPlan({ id: "public-object", text });
        check(
            plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax",
            "public plan",
        );
    }
}
for (const object of [
    "{#x(){}}",
    "{get #x(){}}",
    "{set #x(v){}}",
    "{*#x(){}}",
    "{async #x(){}}",
    "{async *#x(){}}",
    "{#x:1}",
    "{#x}",
    "{1}",
    "{1n}",
    "{'x'}",
    "{[x]}",
    "{get x:1}",
    "{set x:1}",
    "{*x:1}",
    "{async x:1}",
    "{async *x:1}",
    "{get [x]:1}",
]) {
    for (const context of [
        "(E);",
        "function f(){return E}",
        "class C{field=E}",
        "class C{#x;method(){return E}}",
    ]) {
        negative(context.replace("E", object));
    }
}
negative("class C{#ok;field={#x(){return this.#ok}}}");
for (const text of [
    "var x=1;({x}).x===1",
    "({1:2})[1]===2",
    "({1n:2})[1]===2",
    "({'x':2}).x===2",
    "({['x']:2}).x===2",
    "({if:2,default:3}).if===2",
    "({'#x'(){return 2}})['#x']()===2",
    "({get x(){return 2}}).x===2",
    "var o={set x(v){this.y=v}};o.x=2;o.y===2",
    "({*x(){yield 2}}).x().next().value===2",
    "({async x(){return 2}}).x() instanceof Promise",
    "({async *x(){yield 2}}).x().next() instanceof Promise",
    "var x='x';({[x](){return 2}}).x()===2",
    "class C{#x=2;m(){return {get x(){return 3},read:(o)=>o.#x}}}var c=new C(),o=c.m();o.x===3&&o.read(c)===2",
    "var x=2;const {[x]:y}={2:3};y===3",
    "var x=2;const {x:y=3}={};y===3",
]) {
    const prepared = prepareBoundedScript(
        { id: "object-valid", text },
        new Realm((_line: string) => {}, "script"),
    );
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
for (const object of ["({#x(){}});", "({1});", "({get x:1});"]) {
    for (const other of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "let q;let q;import.source(class { accessor x = 'combined-scope-veto' });",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [object + other, other + object]) {
            const prepared = prepareBoundedScript(
                { id: "object-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
                "veto: " + text,
            );
        }
    }
}
for (const text of [
    "({#x(){import.source(class { accessor x = 'x' })}});",
    "({#x:import.source(class { accessor x = 'x' })});",
    "({get [import.source(class { accessor x = 'x' })]:1});",
    "({get x:import.source(class { accessor x = 'x' })});",
    "({[import.source(class { accessor x = 'x' })]});",
    "({#x(){return this.#missing}});import.source(class { accessor x = 'private-method-veto' });",
]) {
    const prepared = prepareBoundedScript(
        { id: "object-nested-veto", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
        "nested veto: " + text,
    );
}
console.log("Object grammar certification passed");
