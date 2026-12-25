import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";

function negative(text: string): void {
    let effects = 0;
    const realm = new Realm((_line: string) => {
        effects++;
    }, "script");
    const unit = { id: "formal-error", text: "console.log('must not run');" + text };
    const result = prepareBoundedScript(unit, realm);
    check(
        result.kind === "blocked" && result.rejection.kind === "syntax-error",
        "certified: " + text,
    );
    check(effects === 0, "parse before effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(
        plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax",
        "public audit: " + text,
    );
}
const functions = [
    "function f(P){B}",
    "(function(P){B});",
    "function* f(P){B}",
    "(function*(P){B});",
    "async function f(P){B}",
    "(async function(P){B});",
    "async function* f(P){B}",
    "(async function*(P){B});",
    "(P)=>{B};",
    "async(P)=>{B};",
    "({m(P){B}});",
    "({*m(P){B}});",
    "({async m(P){B}});",
    "({async *m(P){B}});",
    "class C{m(P){B}}",
    "class C{constructor(P){B}}",
    "class C{static m(P){B}}",
];
let count = 0;
for (const template of functions) {
    for (const params of ["x=1,x", "x,...x", "[x],x", "{a:x},x", "{a:x,b:x}"]) {
        negative(template.replace("P", params).replace("B", ""));
        count++;
    }
    for (const params of ["x=1", "...args", "[x]", "{x}"]) {
        negative(template.replace("P", params).replace("B", "'use strict';"));
        count++;
    }
}
check(count === 153, "formal matrix denominator");
for (const template of functions.slice(8)) {
    negative(template.replace("P", "x,x").replace("B", ""));
}
for (const text of [
    "({get x(a){}});",
    "({set x(){}});",
    "({set x(a,b){}});",
    "({set x(...args){}});",
    "({get ['x'](a){}});",
    "({set ['x'](...args){}});",
]) {
    negative(text);
}
for (const invalid of ["(x,x)=>{};", "function f(x=1){'use strict';}", "({get x(a){}});"]) {
    negative("var x=;" + invalid);
    for (const unsupported of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "var x=;import.source(class { accessor x = 'formal-veto' });",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [invalid + unsupported, unsupported + invalid]) {
            const result = prepareBoundedScript(
                { id: "formal-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                result.kind === "blocked" && result.rejection.kind !== "syntax-error",
                "whole-source veto: " + text,
            );
        }
    }
}
const positives = [
    "function f(a,a){return a} console.log(f(1,2))",
    "function* f(a,a){yield a}console.log(f(1,2).next().value)",
    "function* f(a,a){arguments[1]=2;return a}console.log(f(0,1).next().value)",
    "async function f(a,a){return a}f(1,2).then(x=>console.log(x))",
    "async function* f(a,a){yield a}f(1,2).next().then(x=>console.log(x.value))",
    "'use strict';function f(a=2){return a}console.log(f())",
    "function f(a=2){'not strict';return a}console.log(f())",
    "({set x(a=2){console.log(a)}}).x=undefined",
    "({set x([a]){console.log(a)}}).x=[2]",
    "var f=(a=2)=>a;console.log(f())",
    "class C{m(a=2){return a}}console.log(new C().m())",
];
for (const text of positives) {
    const output: string[] = [];
    const realm = new Realm((line: string) => {
        output.push(line);
    }, "script");
    const prepared = prepareBoundedScript({ id: "formal-valid", text }, realm);
    check(prepared.kind === "ready", "valid: " + text);
    if (prepared.kind !== "ready") {
        continue;
    }
    const session = createScriptSession();
    check(
        evaluateScript(session, prepared.record).completion.type === "normal",
        "execution: " + text,
    );
    check(drainScriptJobs(session).failures.length === 0, "jobs: " + text);
    check(output.join("") === "2", "result: " + text);
}
console.log("formal parameter certification passed");
