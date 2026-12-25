import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function negative(text: string, strict = false): void {
    let effects = 0;
    const unit = {
        id: "context-error",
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
        "certified: " + text,
    );
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
for (const expression of ["super.x", "super[x]", "super()", "super(...xs)"]) {
    for (const template of [
        "E;",
        "()=>E;",
        "async()=>E;",
        "function f(){E;}",
        "function* f(){E;}",
        "async function f(){E;}",
        "async function* f(){E;}",
        "function f(x=E){}",
        "({m(){function f(){E;}}});",
        "class C extends B{constructor(){function f(){E;}}}",
        "class C{[E](){}}",
        "({[E](){}});",
    ]) {
        negative(template.replace("E", expression));
        negative(template.replace("E", expression), true);
    }
}
for (const text of [
    "class C{constructor(){super()}}",
    "class C extends B{m(){super()}}",
    "class C extends B{static m(){super()}}",
    "class C extends B{x=super()}",
    "class C extends B{static x=super()}",
    "class C extends B{static{super()}}",
    "class C extends B{constructor(){new super()}}",
    "({m(){super()}});",
    "({m(){()=>super()}});",
    "({m(x=super()){}});",
    "({*m(){super()}});",
    "({async m(){super()}});",
    "({async *m(){super()}});",
    "new.target;",
    "()=>new.target;",
    "async()=>new.target;",
    "({[new.target](){}});",
    "class C{[new.target](){}}",
    "class C extends new.target{}",
]) {
    negative(text);
    negative(text, true);
}
for (const invalid of ["super.x;", "class C{constructor(){super()}}", "new.target;"]) {
    for (const unsupported of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [invalid + unsupported, unsupported + invalid]) {
            const result = prepareBoundedScript(
                { id: "context-veto", text },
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
    "class B{constructor(){this.x=2}}class C extends B{constructor(){super()}}new C().x===2",
    "class B{constructor(){this.x=2}}class C extends B{constructor(){(()=>super())()}}new C().x===2",
    "class B{constructor(){this.x=2}}class C extends B{constructor(x=super()){}}new C().x===2",
    "var p={x:2},o={__proto__:p,m(){return super.x}};o.m()===2",
    "var p={x:2},o={__proto__:p,m(x=super.x){return x}};o.m()===2",
    "var p={x:2},o={__proto__:p,m(){return (()=>super.x)()}};o.m()===2",
    "var p={x:2},o={__proto__:p,m(){return eval('super.x')}};o.m()===2",
    "var p={x:2},o={__proto__:p,m(){return class C{[super.x](){return 3}}}};var C=o.m();new C()[2]()===3",
    "class B{get x(){return 2}}class C extends B{y=super.x}new C().y===2",
    "class B{}B.x=2;class C extends B{static y=super.x;static{this.z=super.x}}C.y===2&&C.z===2",
    "class C{constructor(){this.t=new.target}}new C().t===C",
    "function f(){return new.target}f()===undefined&&new f()===f",
    "function f(){return (()=>new.target)()}new f()===f",
    "function f(){return eval('new.target')}new f()===f",
    "function f(x=new.target){return x}new f()===f",
    "class C{field=new.target;static field=new.target}new C().field===undefined&&C.field===undefined",
    "var ok=false;try{eval('new.target')}catch(e){ok=e instanceof SyntaxError}ok",
    "var ok=false;try{Function('return super.x')}catch(e){ok=e instanceof SyntaxError}ok",
    "function f(){var ok=false;try{(0,eval)('new.target')}catch(e){ok=e instanceof SyntaxError}return ok}f()",
]) {
    const prepared = prepareBoundedScript(
        { id: "context-valid", text },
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
console.log("contextual expression certification passed");
