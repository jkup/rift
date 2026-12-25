import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptPreparation, parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import type { DeclarationNodes } from "../src/script-declarations.js";

function expect(text: string, certified: boolean): void {
    let effects = 0;
    const result = prepareBoundedScript(
        { id: "call-target", text: "console.log('must not run');" + text },
        new Realm((_line: string) => {
            effects++;
        }, "script"),
    );
    check(result.kind === "blocked", "blocked: " + text);
    if (result.kind !== "blocked") {
        return;
    }
    check(
        certified
            ? result.rejection.kind === "syntax-error" &&
                  result.rejection.ruleCode === "assignment-target"
            : result.rejection.kind === "unsupported-syntax",
        "classification: " + text,
    );
    check(effects === 0, "no effects");
    const publicPlan = parseBoundedScriptDeclarationPlan({ id: "public", text });
    check(
        publicPlan.kind === "blocked" && publicPlan.rejection.kind === "unsupported-syntax",
        "public audit",
    );
}
function ready(text: string): void {
    const plan = parseBoundedScriptDeclarationPlan({ id: "sloppy", text });
    const result = prepareBoundedScript(
        { id: "sloppy", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(plan.kind === "complete" && result.kind === "ready", "sloppy call target: " + text);
}
expect(
    "function strict(){'use strict';f()=1;} import.source(class { accessor x = 'veto' });",
    false,
);
const targets = [
    "f()=1;",
    "f()+=1;",
    "f()**=2;",
    "f()++;",
    "--f();",
    "(f())=1;",
    "f()()=1;",
    "for(f() in {}){}",
    "for(f() of []){}",
    "for((f()) of []){}",
];
for (const head of ["1", "null", "true", "x+1", "new F()", "this", "x?y:z"]) {
    expect("for(" + head + " in {}){}", true);
    expect("for(" + head + " of []){}", true);
    expect("for(" + head + " of []){} import.source(class { accessor x = 'x' });", false);
}
for (const target of targets) {
    expect("function strict(){'use strict';" + target + "}", true);
    expect("class C {m(){" + target + "}}", true);
    expect("class C {static{" + target + "}}", true);
    expect("function strict(){'use strict';function nested(){" + target + "}}", true);
    ready(target);
    ready("function strict(){'use strict';}" + target);
    expect("function strict(){'use strict';f()=1;}" + target, true);
    expect(
        "function strict(){'use strict';" + target + '} import.source(class { accessor x = "x" });',
        false,
    );
}
for (const text of [
    "f`x`=1;",
    "f`x`++;",
    "for(f`x` of []){}",
    "f?.()=1;",
    "f()&&=1;",
    "f()||=1;",
    "f()??=1;",
    "class C extends Object{constructor(){super()=1;}}",
]) {
    expect(text, true);
}
for (const text of [
    "({[f()=1](){'use strict';}});",
    "({[f()=1](x=0){}});",
    "function f(x=g()=1){}",
]) {
    ready(text);
}
const nodes: DeclarationNodes = {
    assignmentNameEligible: new Map(),
    source: { text: "" },
    body: [],
    scopes: new Map(),
    declarations: new Map(),
};
const inherited = parseBoundedScriptPreparation({ id: "inherited", text: "f()=1;" }, nodes, true);
check(
    inherited.kind === "blocked" &&
        inherited.rejection.kind === "syntax-error" &&
        inherited.rejection.ruleCode === "assignment-target",
    "inherited strictness",
);
console.log("call target certification passed");
