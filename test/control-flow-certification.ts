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
        id: "control-error",
        text: (strict ? "'use strict';" : "") + "console.log('must not run');" + text,
    };
    const result = prepareBoundedScript(unit, realm);
    check(
        result.kind === "blocked" &&
            result.rejection.kind === "syntax-error" &&
            result.rejection.ruleCode === "control-flow",
        "certified: " + text,
    );
    check(effects === 0, "parse before effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(
        plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax",
        "public plan: " + text,
    );
}
const invalid = [
    "break;",
    "continue;",
    "{break;}",
    "{continue;}",
    "label:{continue label;}",
    "label:if(false){continue label;}",
    "while(false){continue missing;}",
    "while(false){break missing;}",
    "switch(0){case 0:continue;}",
    "label:switch(0){default:continue label;}",
    "outer:while(false){function f(){continue outer;}}",
    "outer:while(false){function f(){break outer;}}",
    "while(false){var f=()=>{break;}}",
    "while(false){function* f(){continue;}}",
    "while(false){async function f(){break;}}",
    "label:{class C{m(){break label;}}}",
    "label:{class C{static{break label;}}}",
    "a:a:while(false){}",
    "a:{a:{}}",
    "a:while(false){a:;}",
    "switch(0){default:;default:;}",
    "switch(0){default:;case 1:;default:;}",
    "throw;",
    "throw",
    "if(true){throw}",
];
for (const text of invalid) {
    negative(text);
    negative(text, true);
}
for (const newline of ["\n", "\r", "\r\n", "\u2028", "\u2029", "/*\n*/"]) {
    for (const next of ["1;", ";", "var x=1;"]) {
        negative("throw" + newline + next);
    }
}
for (const text of ["break;", "a:a:;", "throw\n1;", "switch(0){default:;default:;}"]) {
    for (const unsupported of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const source of [text + unsupported, unsupported + text]) {
            const result = prepareBoundedScript(
                { id: "control-veto", text: source },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                result.kind === "blocked" && result.rejection.kind !== "syntax-error",
                "whole-source veto: " + source,
            );
        }
    }
}
const positives = [
    "var n=0;a:b:for(var i=0;i<3;i++){n++;continue a}n===3",
    "var n=0;a:{n++;break a;n++}n===1",
    "var n=0;a:{function f(){a:{break a}return 2}n=f();break a}n===2",
    "a:;a:;true",
    "function f(){return\n1}f()===undefined",
    "while(false){break\nmissing;}true",
    "while(false){continue\nmissing;}true",
    "var n=0;switch(0){case 0:n=2;break;default:n=3}n===2",
    "var n=0;try{throw (\n2)}catch(e){n=e}n===2",
    "var n=0;try{throw /* no newline */2}catch(e){n=e}n===2",
];
for (const text of positives) {
    const prepared = prepareBoundedScript(
        { id: "control-valid", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(prepared.kind === "ready", "valid: " + text);
    if (prepared.kind !== "ready") {
        continue;
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "result: " + text,
    );
}
console.log("control flow certification passed");
