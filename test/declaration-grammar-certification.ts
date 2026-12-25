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
            { id: "declaration-grammar", text },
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
        const plan = parseBoundedScriptDeclarationPlan({ id: "declaration-public", text });
        check(
            plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax",
            "public plan",
        );
    }
}
for (const declaration of [
    "const x;",
    "const x,y=1;",
    "const x=1,y;",
    "var [x];",
    "let {x};",
    "const [x];",
    "var {x},y=1;",
    "let y=1,[x];",
    "let {x:y=1};",
]) {
    for (const context of [
        "E",
        "{E}",
        "function f(){E}",
        "function* f(){E}",
        "async function f(){E}",
        "class C{static{E}}",
        "switch(0){case 0:E}",
    ]) {
        negative(context.replace("E", declaration));
    }
}
for (const head of [
    "var x=1",
    "let x=1",
    "const x=1",
    "var [x]=[]",
    "let {x}={}",
    "const [x]=[]",
    "var x,y",
    "let x,y",
    "const x,y=1",
    "var x=1,y",
    "let [x],y",
    "var [x],[y]",
]) {
    negative("for(" + head + " of[]){}");
    negative("async function f(){for await(" + head + " of[]){}}");
    if (head !== "var x=1") {
        negative("for(" + head + " in{}){}");
    }
}
for (const head of ["const x", "let [x]", "var {x}", "const [x],y=1"]) {
    negative("for(" + head + ";;){}");
}
for (const text of [
    "var x;let y;const z=1;x===undefined&&y===undefined&&z===1",
    "var [x]=[1],y=2;let {a:z}={a:3};const [w]=[4];x+y+z+w===10",
    "var n=0;for(var x=1,y=2;n<2;n++){}x+y+n===5",
    "var n=0;for(let [x]=[1],y=2;n<2;n++){if(x+y!==3)throw 1}n===2",
    "var n=0;for(const {x}={x:1},y=2;n<2;n++){if(x+y!==3)throw 1}n===2",
    "var n=0;for(var [x] of[[1],[2]])n+=x;n===3",
    "var n=0;for(let {x} of[{x:1},{x:2}])n+=x;n===3",
    "var n=0;for(const x in{a:1,b:2})n++;n===2",
    "for(var x=('a' in{a:1});false;){}x===true",
    "for(var x=1 in{}){}x===1",
]) {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "declaration-valid", text }, realm);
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
for (const invalid of [
    "const x;",
    "let [x];",
    "for(var x,y of[]){}",
    "for(let x=1 in{}){}",
    "async function f(){for await(var [x]=[] of[]){}}",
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
                { id: "declaration-veto", text },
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
    "for(var x=import.source(class { accessor x = 'x' }),y of[]){}",
    "for(let {x=import.source(class { accessor x = 'x' })}={} in{}){}",
    "let {x=import.source(class { accessor x = 'x' })};",
    "for(const [x]=[] of import.source(class { accessor x = 'x' })){}",
    "for(let x=1 in{}){import.source(class { accessor x = 'x' })}",
]) {
    const prepared = prepareBoundedScript(
        { id: "nested-declaration-veto", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
        "nested veto: " + text,
    );
}
console.log("Declaration grammar certification passed");
