import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { prepareModule } from "../src/module-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

const realm = new Realm((_line: string) => {}, "script");
const declarations = [
    "import value from 'x';",
    "import source x from 'x';",
    "import source source from 'x';",
    "import source from from 'x';",
    "import source x from 'x' with {type:'text'};",
    "import {value as local} from 'x';",
    "import * as ns from 'x';",
    "import 'x';",
    "export default 1;",
    "export default function(){}",
    "export const value=1;",
    "export * from 'x';",
    "export {value} from 'x';",
];
const expressions = [
    "typeof import;",
    "typeof import.source;",
    "import.source();",
    "import.source(...[]);",
    "import.source('x', {}, 0);",
    "import.so\\u0075rce('x');",
    "new import.source('x');",
    "import.source('x') = 0;",
    "typeof import; import.source('veto');",
    "import.source('veto'); typeof import;",
    "import('x',{},()=>import.source('veto'));",
    "void import;",
    "(import);",
    "import('x',{},1);",
    "import('x',{},1,2,3);",
    "import('x',{},()=>{let x=1;return x;});",
];
for (const source of [...declarations, ...expressions]) {
    for (const wrapped of [
        source,
        "()=>{" + source + "};",
        "async()=>{" + source + "};",
        "function* f(){" + source + "}",
        "class C{m(){" + source + "}}",
    ]) {
        const prepared = prepareBoundedScript(
            { id: "invalid", text: "globalThis.effect=true;" + wrapped },
            realm,
        );
        check(prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error", wrapped);
    }
}
for (const source of expressions) {
    const prepared = prepareModule({ id: "invalid-module", text: source }, realm);
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error",
        "module " + source,
    );
}
for (const source of declarations) {
    check(
        prepareModule({ id: "valid-module", text: source }, realm).kind === "ready",
        "valid Module declaration " + source,
    );
}
for (const source of [
    "import('x',{},()=>import.source(class { accessor x = 'veto' }));",
    "import('x',{},()=>{ @ });",
    "typeof import; import.source(class { accessor x = 'veto' });",
    "import.source(class { accessor x = 'veto' }); typeof import;",
    "import value from 'x'; @",
    "@; export default 1;",
    "export default import.source(class { accessor x = 'veto' });",
]) {
    for (const module of [false, true]) {
        const unit = { id: "veto", text: source };
        const prepared = module ? prepareModule(unit, realm) : prepareBoundedScript(unit, realm);
        check(
            prepared.kind === "blocked" && prepared.rejection.kind === "unsupported-syntax",
            "whole-source veto " + source,
        );
    }
}
for (const source of [
    "import('x');",
    "import.source('x');",
    "import.source('x',);",
    "import.source('x',{},);",
    "new (import.source('x'));",
    "import.source('x')?.then;",
    "async function f(){await import.source('resource');}",
    "import('x',);",
    "import('x',{});",
    "import('x',{},);",
    "({import(){return 1}}).import();",
]) {
    check(
        prepareBoundedScript({ id: "valid", text: source }, realm).kind === "ready",
        "valid Script expression " + source,
    );
}
const session = createScriptSession({ maxSteps: 100000, maxCalls: 64 });
const evaluated = prepareBoundedScript(
    {
        id: "eval-goals",
        text: `
    let count=0;
    for(const text of ["import value from 'x';", "export default 1;", "typeof import;", "import('x',{},1)"]) {
        try { eval(text); } catch(e) { if(e instanceof SyntaxError)count++; }
        try { (0,eval)(text); } catch(e) { if(e instanceof SyntaxError)count++; }
        try { Function(text); } catch(e) { if(e instanceof SyntaxError)count++; }
    }
    count===12 && globalThis.effect===undefined;
`,
    },
    realm,
);
check(evaluated.kind === "ready", "prepare eval checks");
if (evaluated.kind === "ready") {
    const result = evaluateScript(session, evaluated.record).completion;
    check(
        result.type === "normal" && result.value.kind === "boolean" && result.value.value,
        "eval and Function retain the Script/function goals",
    );
}
const budget = prepareBoundedScript(
    { id: "budget", text: "typeof import;" + "(".repeat(140) + "0" + ")".repeat(140) },
    realm,
);
check(
    budget.kind === "blocked" && budget.rejection.kind === "unsupported-syntax",
    "an exhausted rejection audit cannot certify the original syntax error",
);
console.log("Module Script grammar passed");
