import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
function negative(
    text: string,
    strict: boolean,
    rule: "grammar-syntax" | "restricted-identifier" = "grammar-syntax",
): void {
    let effects = 0;
    const unit = {
        id: "grammar-boundary",
        text: (strict ? "'use strict';" : "") + "console.log('must not run');" + text,
    };
    const prepared = prepareBoundedScript(
        unit,
        new Realm((_line: string) => {
            effects++;
        }, "script"),
    );
    check(
        prepared.kind === "blocked" &&
            prepared.rejection.kind === "syntax-error" &&
            prepared.rejection.ruleCode === rule,
        "certified: " + unit.text,
    );
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
for (const text of [
    "x y;",
    "var x=1 var y=2;",
    "let x=1 let y=2;",
    "'a' 'b';",
    "1 2;",
    "/x/ y;",
    "/./\\u0067;",
    "async function f(){await /x/ y;}",
    "class C{x y}",
    "class C{x=1 y=2}",
    "class C{static x=1 static y=2}",
    "class C{#x=1 #y=2}",
    "({a:1 b:2});",
    "({a b});",
    "({a:1 ...b});",
    "({a(){} b(){}});",
    "({g\\u0065t m(){}});",
    "({s\\u0065t m(v){}});",
    "({a\\u0073ync m(){}});",
    "({a\\u0073ync *m(){}});",
    "class C{g\\u0065t m(){}}",
    "class C{s\\u0065t m(v){}}",
    "class C{a\\u0073ync m(){}}",
    "class C{st\\u0061tic m(){}}",
    "class C{m(){super.#x}}",
    "class C{#x;m(){super.#x}}",
    "({m(){super.#x}});",
    "class C{m(){super.'x'}}",
    "for(;){}",
    "for(){}",
    "for(a;b){}",
    "for(a b c){}",
    "for(a;b;c;d){}",
    "for(;;;){}",
    "for(a;b;;c){}",
    "for(var a=0;a<1;a++;a--){}",
    "for(let a=0;a<1;a++;a--){}",
    "for(const a=0;a<1;a;a){}",
    "for(x in a;1;){}",
    "for(var x in a;1;){}",
    "for(x of [],[]){}",
    "for(let x of [],[]){}",
    "for(var x of [],[]){}",
    "async function f(){for await(x of [],[]) {}}",
    "for(a;b)",
    "for(;;)",
    "if(0)else;",
    "if(0)",
    "if(0);else",
    "function f(){while(0)}",
    "with({})",
]) {
    negative(text, false);
    negative(text, true);
}
for (const text of ["async function f(){let\nawait 0;}", "function* f(){let\nyield 0;}"]) {
    negative(text, false, "restricted-identifier");
    negative(text, true, "restricted-identifier");
}
negative("function f(){let\nyield 0;}", false);
negative("function f(){let\nyield 0;}", true);
for (const invalid of [
    "x y;",
    "({a b});",
    "class C{x y}",
    "async function f(){let\nawait 0;}",
    "function* f(){let\nyield 0;}",
    "for(a;b;c;d){}",
    "for(x of [],[]){}",
    "if(0)else;",
]) {
    for (const other of [
        "import('resource');",
        "async function f(){await import('resource');}",
        "import('x');",
        "import('veto');",
        "var q=;",
        "({a:1 [key]:2});",
        "let q;let q;",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [invalid + other, other + invalid]) {
            const prepared = prepareBoundedScript(
                { id: "grammar-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
                "whole-source veto: " + text,
            );
        }
    }
}
// Extra header operands must remain visible to the rejection audit.
for (const text of [
    "for(;;a;import('veto')){}",
    "for(x of [],import('veto')){}",
    "for(;;a;function(){let q;let q;}){}",
    "for(x of [],function(){let q;let q;}){}",
]) {
    const prepared = prepareBoundedScript(
        { id: "loop-header-veto", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
        "retained header: " + text,
    );
}
for (const text of [
    "using r=null;",
    "{using r=null;}",
    "async function f(){await using r=null;}",
    "function f(){using r=null;}",
    "using /* comment */ r=null;",
    "async function f(){await /* comment */ using r=null;}",
]) {
    const prepared = prepareBoundedScript(
        { id: "resource-boundary", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        text.startsWith("using")
            ? prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error"
            : prepared.kind === "ready",
        "resource declaration context: " + text,
    );
}
for (const text of [
    "var x=1\nvar y=2\nx+y===3",
    "var x=1;var y=2;x+y===3",
    "var using=1;using\nusing=2;using===2",
    "let\nawait=2;await===2",
    "function f(){let\nyield=3;return yield}f()===3",
    "function* f(){var let=1;if(true)let\nyield 3;}f().next().value===3",
    "async function f(){var let=1;if(true)let\nawait 0;}typeof f==='function'",
    "class C{x=1\ny=2}new C().x+new C().y===3",
    "class C{g\\u0065t\nm(){return 2}}new C().get===undefined&&new C().m()===2",
    "class C{a\\u0073ync\nm(){return 2}}new C().async===undefined&&new C().m()===2",
    "class C{st\\u0061tic\nm(){return 2}}new C().static===undefined&&new C().m()===2",
    "({a:1,b:2}).a===1",
    "var get=1;({g\\u0065t,m(){return 2}}).get===1",
    "({get m(){return 2}}).m===2",
    "({async m(){return 2}}).m instanceof Function",
    "class B{get x(){return 3}}class C extends B{m(){return super.x}}new C().m()===3",
    "var o={x:1};o['x']===1",
    "/x/.test('x')",
    "async function f(){return await /x/}f() instanceof Promise",
    "var n=0;for(;;){n++;break}n===1",
    "var n=0;for(n=0;n<3;n++,n++){}n===4",
    "var n=0;for(var x in ({a:1},{b:2})){n++}n===1&&x==='b'",
    "var n=0;for(var x of ([1],[2])){n+=x}n===2",
    "var n=0;if(false);else n=1;n===1",
    "var n=0;do n++;while(false);n===1",
]) {
    const prepared = prepareBoundedScript(
        { id: "grammar-valid", text },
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
console.log("Grammar boundary certification passed");
