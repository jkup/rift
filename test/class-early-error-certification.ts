import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";

function check(condition: boolean, message: string): void {
    if (!condition) {
        throw new Error(message);
    }
}

const bodies = [
    "get x(a){}",
    "get x(...args){}",
    "get x({a}){}",
    "set x(){}",
    "set x(a,b){}",
    "set x(...args){}",
    "static get x(a){}",
    "static set x(a,b){}",
    "get #x(a){}",
    "set #x(){}",
    "get ['x'](a){}",
    "set ['x'](...args){}",
    "constructor(){} constructor(){}",
    "constructor(){} 'constructor'(){}",
    "constructor(){} c\\u006fnstructor(){}",
    "*constructor(){}",
    "async constructor(){}",
    "async *constructor(){}",
    "get constructor(){}",
    "set constructor(value){}",
    "constructor;",
    "constructor=sideEffect();",
    "static constructor;",
    "static constructor=sideEffect();",
    "static prototype(){}",
    "static *prototype(){}",
    "static async prototype(){}",
    "static get prototype(){}",
    "static set prototype(value){}",
    "static prototype;",
    "static prototype=sideEffect();",
    "static pr\\u006ftotype;",
    "static 'prototype'(){}",
];
let negatives = 0;
for (const body of bodies) {
    for (const prefix of ["class C", "(class", "class C extends Object", "(class extends Object"]) {
        const text = prefix + "{" + body + "}" + (prefix.startsWith("(") ? ");" : "");
        let effects = 0;
        const realm = new Realm((_line: string) => {
            effects++;
        }, "script");
        const unit = { id: "class-error", text: "console.log('must not execute');" + text };
        const result = prepareBoundedScript(unit, realm);
        check(
            result.kind === "blocked" &&
                result.rejection.kind === "syntax-error" &&
                result.rejection.ruleCode === "class-definition",
            "certified class error: " + text,
        );
        check(effects === 0, "no effects during preparation");
        const publicPlan = parseBoundedScriptDeclarationPlan(unit);
        check(
            publicPlan.kind === "blocked" && publicPlan.rejection.kind === "unsupported-syntax",
            "non-certifying public plan: " + text,
        );
        negatives++;
    }
}
check(negatives === 132, "class negative denominator");

for (const invalid of [
    "class C {constructor;}",
    "class C {constructor(){} constructor(){}} ",
    "class C {get x(a){}}",
    "class C {set x(){}} ",
]) {
    for (const unsupported of [
        'import x from "x";',
        "import.source('veto');",
        "var x=;",
        "class D {field=;}",
        "(".repeat(300) + "0" + ")".repeat(300) + ";",
    ]) {
        for (const text of [invalid + unsupported, unsupported + invalid]) {
            const result = prepareBoundedScript(
                { id: "class-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                result.kind === "blocked" && result.rejection.kind !== "syntax-error",
                "incomplete grammar cannot certify: " + text,
            );
        }
    }
}

const positives = [
    "class C {set x(value=7){this.y=value}}var c=new C();c.x=undefined;c.y===7",
    "class C {set x([value]){this.y=value}}var c=new C();c.x=[7];c.y===7",
    "class C {set x({value}){this.y=value}}var c=new C();c.x={value:7};c.y===7",
    "class C {constructor(){this.x=7}}new C().x===7",
    "class C {constructor(){} static constructor(){return 7}}C.constructor()===7",
    "class C {prototype=7}new C().prototype===7",
    "class C {prototype(){return 7}}new C().prototype()===7",
    "class C {['constructor']=7}new C().constructor===7",
    "class C {constructor(){} ['constructor'](){return 7}}new C().constructor()===7",
    "class C {static ['constructor']=7}C.constructor===7",
    "class C {get x(){return 7} set x(value){}}new C().x===7",
    "class C {constructor(){class D {constructor(){this.x=7}}this.x=new D().x}}new C().x===7",
    "class C extends Object {constructor(){super();this.x=7}}new C().x===7",
];
for (const text of positives) {
    const prepared = prepareBoundedScript(
        { id: "valid-class", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(prepared.kind === "ready", "valid class: " + text);
    if (prepared.kind !== "ready") {
        continue;
    }
    const result = evaluateScript(
        createScriptSession({ maxSteps: 10000, maxCalls: 64 }),
        prepared.record,
    ).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
console.log("class early error certification passed");
