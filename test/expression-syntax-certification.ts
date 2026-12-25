import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function negative(text: string, strict = false): void {
    let effects = 0;
    const unit = {
        id: "expression-error",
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
            result.rejection.ruleCode === "expression-syntax",
        "certified: " + unit.text,
    );
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
for (const text of [
    "a??b||c;",
    "a||b??c;",
    "a??b&&c;",
    "a&&b??c;",
    "a??b??c||d;",
    "a&&b??c??d;",
    "a??b||c&&d;",
    "a||b&&c??d;",
    "-2**3;",
    "+2**3;",
    "!x**2;",
    "~x**2;",
    "typeof x**2;",
    "void x**2;",
    "delete o.x**2;",
    "async function f(){return await 1**2}",
    "({__proto__:null,__proto__:null});",
    "({'__proto__':null,__pr\\u006fto__:null});",
    "({__proto__:null,x:1,__proto__:null});",
    "({x=1});",
    "var o={x=1,y};",
    "f({x=1});",
    "[{x=1}];",
    "x\n=>x;",
    "(x)\r\n=>{return x};",
    "(x=1)/*\n*/=>x;",
    "async(x)\n=>x;",
    "a?.b``;",
    "a?.b`x${1}y`;",
    "a?.``;",
    "a?.`x${1}y`;",
    "a?.[f()]`x${g()}y`;",
    "a?.()``;",
    "a++``;",
    "();",
    "(a,);",
    "(...a);",
    "var x=...a;",
    "var f=...x=>x;",
    "f((...x));",
    "var x=[...(a,)];",
]) {
    negative(text);
    negative(text, true);
}
for (const text of [
    "delete x;",
    "delete (((x)));",
    "function f(){delete x}",
    "(()=>delete x);",
    "({m(){delete x}});",
    "var o={ [delete x](){}};",
]) {
    negative(text, true);
}
for (const text of [
    "function f(){'use strict';delete x}",
    "({m(){'use strict';delete x}});",
    "class C{m(){delete x}}",
    "class C{static{delete x}}",
]) {
    negative(text);
}
for (const text of [
    "a??b||c;",
    "({x=1});",
    "({__proto__:1,__proto__:2});",
    "function f(){'use strict';delete x}",
]) {
    for (const source of [
        text + "{function g(){}function g(){}}",
        "{function g(){}function g(){}}" + text,
    ]) {
        negative(source);
    }
    for (const unsupported of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "(".repeat(300) + "0" + ")".repeat(300),
        "{function g(){}function g(){}}import.source(class { accessor x = 'duplicate-veto' });",
    ]) {
        for (const source of [text + unsupported, unsupported + text]) {
            const result = prepareBoundedScript(
                { id: "expression-veto", text: source },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                result.kind === "blocked" && result.rejection.kind !== "syntax-error",
                "whole-source veto: " + source,
            );
        }
    }
}
for (const source of [
    "a?.`x${import.source(class { accessor x = 'x' })}y`;",
    "a?.b`x${import.source(class { accessor x = 'x' })}y`;",
    "(x=import.source(class { accessor x = 'x' }))\n=>x;",
    "x\n=>{import.source(class { accessor x = 'veto' });};",
    "a?.b`x${function(){let x;let x;}}y`;import.source(class { accessor x = 'combined-scope-veto' });",
    "(...import.source(class { accessor x = 'x' }));",
    "(import.source(class { accessor x = 'x' }),);",
    "var f=...x=>{import.source(class { accessor x = 'veto' });};",
    "(...function(){let q;let q;});import.source(class { accessor x = 'combined-scope-veto' });",
]) {
    const result = prepareBoundedScript(
        { id: "expression-retained-content", text: source },
        new Realm((_line: string) => {}, "script"),
    );
    check(result.kind === "blocked" && result.rejection.kind !== "syntax-error", source);
}
for (const text of ["(null??0)||2", "null??(0||2)", "(1&&null)??2", "null??(1&&2)"]) {
    const prepared = prepareBoundedScript(
        { id: "grouping", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(prepared.kind === "ready", "valid grouping");
    if (prepared.kind !== "ready") {
        continue;
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    check(
        result.type === "normal" && result.value.kind === "number" && result.value.value === 2,
        "grouped result",
    );
}
for (const text of [
    "(-2)**3===-8 && 2**-3===0.125",
    "var x=1;++x**3===8",
    "var x=2;x++**3===8&&x===3",
    "delete missing === true",
    "var x=1;(delete x)===false && x===1",
    "'use strict';var o={x:1};delete o.x && !('x' in o)",
    "var o={ [delete missing](){'use strict';return 2} };o.true()===2",
    "var o={__proto__:null,['__proto__']:2};o.__proto__===2&&Object.getPrototypeOf(o)===null",
    "var __proto__=2;({__proto__,__proto__}).__proto__===2",
    "var o={__proto__:null,__proto__(){return 2}};o.__proto__()===2",
    "var x,y;({__proto__:x,__proto__:y}={['__proto__']:2});x===2&&y===2",
    "var x;({x=2}={});x===2",
    "var f=x=>x;f(2)===2",
    "var f=(x/*\n*/)=>x;f(2)===2",
    "var o={f(){return this===o}};(o?.f)``===true",
    "var o=null;o?.f===undefined",
    "var x=1;x++\n`tag`;x===2",
    "var f=(...x)=>x.length;f(1,2)===2",
    "var f=()=>2;f()===2",
    "var f=(x,)=>x;f(2)===2",
    "function f(...x){return x.length}f(...[1,2])===2",
    "var x=[...[1,2]];x.length===2",
    "var f=({x=2})=>x;f({})===2",
    "var f=({__proto__:x,__proto__:y})=>x+y;f({['__proto__']:2})===4",
    "'use strict';var ok=false;try{eval('delete x')}catch(e){ok=e instanceof SyntaxError}ok",
    "var ok=false;try{Function(\"'use strict';delete x\")}catch(e){ok=e instanceof SyntaxError}ok",
]) {
    const prepared = prepareBoundedScript(
        { id: "expression-valid", text },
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
console.log("expression syntax certification passed");
