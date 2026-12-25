import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function negative(text: string, strict = false): void {
    let effects = 0;
    const realm = new Realm((_line: string) => {
        effects++;
    }, "script");
    const unit = {
        id: "statement-error",
        text: (strict ? "'use strict';" : "") + "console.log('must not run');" + text,
    };
    const result = prepareBoundedScript(unit, realm);
    check(result.kind === "blocked" && result.rejection.kind === "syntax-error", text);
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
const declarations = [
    "let x=1;",
    "let [x]=[];",
    "let {x}={};",
    "let x=1,y=2;",
    "const x=1;",
    "const [x]=[];",
    "const {x}={};",
    "class C{}",
    "function* f(){}",
    "async function f(){}",
    "async function* f(){}",
];
const contexts = [
    "if(false)D",
    "if(true);else D",
    "while(false)D",
    "do D while(false);",
    "for(;false;)D",
    "for(var k in {})D",
    "for(var k of [])D",
    "a:D",
];
let count = 0;
for (const declaration of declarations) {
    for (const context of contexts) {
        const text = context.replace("D", declaration);
        negative(text);
        negative(text, true);
        count += 2;
    }
}
check(count === 176, "placement matrix denominator");
for (const context of contexts) {
    if (context === "do D while(false);") {
        continue;
    }
    for (const suffix of ["x=1;", "{x=1;}"]) {
        const text = "var let=2,x=0;" + context.replace("D", "let\n" + suffix) + "x===1";
        const prepared = prepareBoundedScript(
            { id: "let-newline-statement", text },
            new Realm((_line: string) => {}, "script"),
        );
        check(prepared.kind === "ready", "let newline prepares: " + text);
        if (prepared.kind === "ready") {
            const result = evaluateScript(createScriptSession(), prepared.record).completion;
            check(
                result.type === "normal" && result.value.kind === "boolean" && result.value.value,
                "let newline value: " + text,
            );
        }
    }
}
for (const context of contexts.slice(2, 7)) {
    negative(context.replace("D", "function f(){}"));
    negative(context.replace("D", "function f(){}"), true);
}
for (const context of contexts.slice(0, 7)) {
    negative(context.replace("D", "a:b:function f(){}"));
    negative(context.replace("D", "a:b:function f(){}"), true);
}
for (const text of [
    "if(true)function f(){}",
    "if(false);else function f(){}",
    "a:b:function f(){}",
]) {
    negative(text, true);
    negative("function outer(){'use strict';" + text + "}");
    negative("class C{m(){" + text + "}}");
}
for (const text of ["a:let x;", "while(false)function f(){}", "if(0)const x=1;"]) {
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
        "{function g(){} function g(){}}import.source(class { accessor x = 'duplicate-veto' });",
    ]) {
        for (const source of [text + unsupported, unsupported + text]) {
            const result = prepareBoundedScript(
                { id: "statement-veto", text: source },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                result.kind === "blocked" && result.rejection.kind !== "syntax-error",
                "whole-source veto: " + source,
            );
        }
    }
}
for (const text of [
    "if(true)function f(){return 1}f()===1",
    "if(false);else function f(){return 2}f()===2",
    "if(true)function f(){'use strict';return 3}f()===3",
    "a:b:function f(){return 4}f()===4",
    "var n=0;while(n<1){let [x]=[2];n+=x}n===2",
    "a:{let {x}={x:3};var n=x}n===3",
    "'use strict';if(true){function f(){return 1}var n=f()}n===1",
    "var let=2;if(true)let;true",
    "var let=2;a:let;let===2",
    "var let=2;do let\nwhile(false);let===2",
]) {
    const prepared = prepareBoundedScript(
        { id: "statement-valid", text },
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
console.log("statement placement certification passed");
