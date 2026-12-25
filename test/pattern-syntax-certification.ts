import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function negative(text: string, strict = false): void {
    let effects = 0;
    const unit = {
        id: "pattern-error",
        text: (strict ? "'use strict';" : "") + "console.log('must not run');" + text,
    };
    const result = prepareBoundedScript(
        unit,
        new Realm((_line: string) => {
            effects++;
        }, "script"),
    );
    check(
        result.kind === "blocked" &&
            result.rejection.kind === "syntax-error" &&
            result.rejection.ruleCode === "pattern-syntax",
        "certified: " + text,
    );
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
const patterns = [
    "[...x=[]]",
    "[...[x]=[]]",
    "[...{x}={}]",
    "[...x,]",
    "[...[x],]",
    "[...{x},]",
    "[...x,y]",
    "[...[x],y]",
    "[...{x},y]",
    "[...x,,]",
    "[x,...y,z]",
    "{...x,}",
    "{...x,y}",
    "{...x={}}",
    "{y,...x,z}",
];
const contexts = [
    "var P=[];",
    "let P=[];",
    "const P=[];",
    "function f(P){}",
    "function* f(P){}",
    "async function f(P){}",
    "async function* f(P){}",
    "({m(P){}});",
    "class C{m(P){}}",
    "try{}catch(P){}",
    "for(var P of []){}",
    "for(let P of []){}",
    "(P)=>0;",
    "async(P)=>0;",
    "(P=[])=>0;",
];
let count = 0;
for (const pattern of patterns) {
    for (const context of contexts) {
        negative(context.replace("P", pattern));
        negative(context.replace("P", pattern), true);
        count += 2;
    }
}
check(count === 450, "binding matrix denominator");
for (const parameters of ["...x,", "...x,y", "...x=[]", "...[x],", "...{x},"]) {
    for (const template of [
        "function f(P){}",
        "function* f(P){}",
        "async function f(P){}",
        "async function* f(P){}",
        "({m(P){}});",
        "class C{m(P){}}",
        "(P)=>0;",
        "async(P)=>0;",
    ]) {
        negative(template.replace("P", parameters));
        negative(template.replace("P", parameters), true);
    }
}
for (const text of [
    "[...x,]=[];",
    "[...x,y]=[];",
    "[...x=[]]=[];",
    "[1]=[];",
    "[f()]=[];",
    "[...f()]=[];",
    "[...x?.y]=[];",
    "[x?.y=1]=[];",
    "[{a:x?.y=1}]=[];",
    "({a:x?.y=1}={});",
    "for([x?.y=1] in {}){}",
    "for({a:x?.y=1} of []){}",
    "async function f(){for await([x?.y=1] of []){}}",
    "({a:1}={});",
    "({a:f()}={});",
    "({...x,}={});",
    "({...x,y}={});",
    "({...x={}}={});",
    "({...[]}={});",
    "({...f()}={});",
    "({m(){}}={});",
    "({get x(){}}={});",
    "([...x,])=>0;",
    "async([...x,])=>0;",
    "({...x,y})=>0;",
]) {
    negative(text);
    negative(text, true);
}
for (const invalid of ["var [...x,]=[];", "function f(...x,){}", "({...x,y}={});"]) {
    for (const unsupported of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "var q=;",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [invalid + unsupported, unsupported + invalid]) {
            const result = prepareBoundedScript(
                { id: "pattern-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                result.kind === "blocked" && result.rejection.kind !== "syntax-error",
                "whole-source veto: " + text,
            );
        }
    }
}
for (const text of [
    "var [...x=import.source(class { accessor x = 'x' })]=[];",
    "var {...x=import.source(class { accessor x = 'x' })}={};",
    "var [...x,y=import.source(class { accessor x = 'x' })]=[];",
    "var {...x,y=import.source(class { accessor x = 'x' })}={};",
    "var [...x=function(a,a){'use strict';}]=[];",
    "var {...x=function(a,a){'use strict';}}={};",
    "[x?.y=import.source(class { accessor x = 'x' })]=[];",
    "[x?.[import.source(class { accessor x = 'x' })]=1]=[];",
    "({a:x?.y=function(){let q;let q;}}={});",
    "for([x?.y=import.source(class { accessor x = 'x' })] of []){}",
    "for([x?.y=1] of import.source(class { accessor x = 'x' })){}",
    "for([x?.y=1] of []){import.source(class { accessor x = 'veto' });}",
]) {
    const result = prepareBoundedScript(
        { id: "tail-veto", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        result.kind === "blocked" && result.rejection.kind !== "syntax-error",
        "recovered tail veto: " + text,
    );
}
for (const text of [
    "function f(a,b,){return arguments.length*10+a+b}f(2,3)===25&&f.length===2",
    "(function(a,){'use strict';return a})(2)===2",
    "function* f(a,a,){return a}f(1,2).next().value===2",
    "async function f(a,){}f.length===1",
    "async function* f(a,){}f.length===1",
    "var o={m(a,){return a}};o.m(2)===2",
    "class C{constructor(a,){this.a=a}m(b,){return this.a+b}}new C(2).m(3)===5",
    "function f({x},){return x}f({x:2})===2",
    "function f([x],){return x}f([2])===2",
    "function f(a=2,){}f.length===0",
    "var f=(a,)=>a;f(2)===2",
    "var [...x]=[1,2];x.join(',')==='1,2'",
    "var x={y:{}};[(x?.y).z=2]=[];x.y.z===2",
    "var x={};[x.y=2]=[];x.y===2",
    "var [...[x,y]]=[1,2];x===1&&y===2",
    "var [...{length:n}]=[1,2];n===2",
    "var {a,...x}={a:1,b:2};x.b===2&&x.a===undefined",
    "var x;[...x]=[1,2];x.length===2",
    "var o={};[...o.x]=[1,2];o.x.length===2",
    "var o={};({...o.x}={a:2});o.x.a===2",
    "var o={};[...(o.x)]=[1,2];o.x.length===2",
    "var f=(...[x,y])=>x+y;f(1,2)===3",
    "var f=(...{length:n})=>n;f(1,2)===2",
]) {
    const prepared = prepareBoundedScript(
        { id: "pattern-valid", text },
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
console.log("pattern syntax certification passed");
