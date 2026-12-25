import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { discoverTests, inputStore, readPolicy, skipReason } from "./runner-input.mjs";
import {
    defaultLimits,
    runProcess,
    executeTest,
    checkHarness,
    classifyResult,
    createBinding,
} from "./runner-execute.mjs";
import { parseScriptDriverResult } from "./script-driver-result.mjs";
import { options, summarize } from "./run.mjs";
import { needsUnsupportedHost } from "./host-services.mjs";
import { mapConcurrent } from "../native-build-runner.mjs";

const scratchRoot = resolve("build/test262-runner-tests");
await mkdir(scratchRoot, { recursive: true });
const directory = await mkdtemp(join(scratchRoot, "run-"));
const corpus = join(directory, "corpus");
await mkdir(join(corpus, "test"), { recursive: true });
await mkdir(join(corpus, "harness"));
const sources = join(directory, "sources");
await mkdir(sources);
// doneprintHandle.js is copied verbatim from Test262 2e58f87d8350ad51224617a041c6e041d52f8444.
// The fixture directory retains Test262's BSD license.
for (const name of ["assert.js", "sta.js", "doneprintHandle.js"]) {
    await writeFile(
        join(corpus, "harness", name),
        await readFile(`test/fixtures/harness-bundle/${name}`),
    );
}
const store = inputStore(corpus, sources);
const policy = { features: { WeakRef: "not implemented" } };
const execution = {
    command: process.env.RIFT_TEST262_TEST_DRIVER ?? process.execPath,
    prefix: process.env.RIFT_TEST262_TEST_DRIVER
        ? []
        : [resolve("build/node/src/host/script-observation-driver.js")],
    directory,
    limits: defaultLimits,
};
async function prepare(name, frontmatter, source) {
    const path = `test/${name}.js`;
    await writeFile(
        join(corpus, path),
        `/*---\ndescription: runner regression\n${frontmatter}\n---*/\n${source}`,
    );
    return store.prepare(path, policy);
}

test("host planning distinguishes supported services from actual unsupported references", () => {
    for (const text of [
        "// $262.agent.start(); $DONE();\n1;",
        "'$262.agent and $DONE';",
        "/\\$262.agent/;",
        "$262.createRealm().global;",
        "$262.AbstractModuleSource.prototype;",
        "$262['detachArrayBuffer'](buffer);",
        "$262['IsHTMLDDA']",
        "$262.IsHTMLDDA();",
        "$262.evalScript('var x = 1');",
    ]) {
        assert.equal(needsUnsupportedHost(text, false), false, text);
    }
    for (const text of [
        "$262.agent.start('');",
        "$262.gc();",
        "$262[key]();",
        "$262['unknownHostService']",
        "$DONE();",
        "eval('$262.agent.start()');",
        "$262.evalScript('$262.gc()');",
    ]) {
        assert.equal(needsUnsupportedHost(text, false), true, text);
    }
});

test("assignment-target certification parses the whole source before accepting an early error", async () => {
    const invalid = [
        "x - y = 1",
        "(x + y) = 1",
        "(x + y) = 1; import.source('x')",
        "true = 1",
        "null += 1",
        "'text' = 1",
        "this = 1",
        "(x ? y : z) = 1",
        "(x, y) = 1",
        "(x = y) = 1",
        "(function(){}) = 1",
        "(class {}) = 1",
        "new Object() = 1",
        "x?.y = 1",
        "++true",
        "false--",
        "(x + y)++",
        "++(x + y)",
    ];
    for (const [index, source] of invalid.entries()) {
        for (const row of await prepare(
            "assignment-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "throw new Test262Error('body ran'); " + source + ";",
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.observation.result.ruleCode, "assignment-target");
        }
    }
    const valid = `var x = 1, y = 2, z = { value: 3 }; x - y; (x) = 4; z.value += 1;
        ++x; z.value--; (z?.value); (z?.value, z).value = 7;
        assert.sameValue(x, 5); assert.sameValue(z.value, 7);`;
    for (const row of await prepare("assignment-valid", "", valid)) {
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
    for (const [index, source] of [
        "(x + y) = 1; import.source(class { accessor x = 'x' });",
        "(x + y) = 1; @",
        "(x + y) = 1; let duplicate; let duplicate; import.source(class { accessor x = 'combined-scope-veto' });",
    ].entries()) {
        for (const row of await prepare(
            "assignment-unsupported-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            assert.equal((await executeTest(row, execution)).status, "unsupported", source);
        }
    }
    for (const row of await prepare(
        "assignment-combined-scope",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "throw new Test262Error('body ran'); (x + y) = 1; let duplicate; let duplicate;",
    )) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, "pass");
        assert.equal(result.observation.testBodyEvaluated, false);
        assert.equal(result.observation.result.ruleCode, "grammar-syntax");
    }
    for (const row of await prepare(
        "call-target-mode",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "f() = 1;",
    )) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, row.variant === "strict" ? "pass" : "fail");
        assert.equal(result.observation.testBodyEvaluated, false);
    }
});

test("sloppy call targets produce runtime errors after evaluating only the target", async () => {
    const rows = await prepare(
        "call-target-runtime",
        "flags: [noStrict]",
        "var trace='';function f(){trace+='f';return 0}assert.throws(ReferenceError,function(){f()=(trace+='rhs')});assert.sameValue(trace,'f');",
    );
    const result = await executeTest(rows[0], execution);
    assert.equal(result.status, "pass");
    assert.equal(result.observation.testBodyEvaluated, true);
});

test("formal parameter errors are certified without executing the negative body", async () => {
    const sources = [
        "(a,a)=>{};",
        "function f(a=1){'use strict';}",
        "({get x(a){}});",
        "class C{m(a,a){}}",
    ];
    for (const [index, source] of sources.entries()) {
        const rows = await prepare(
            "formal-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "throw new Test262Error('body ran');" + source,
        );
        for (const row of rows) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.testBodyEvaluated, false);
        }
    }
    const rows = await prepare(
        "formal-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "(a,a)=>{}; import.source(class { accessor x = 'x' });",
    );
    for (const row of rows) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("control-flow errors remain parse-only and preserve unsupported-source vetoes", async () => {
    for (const [index, source] of [
        "break;",
        "a:{continue a;}",
        "a:a:;",
        "throw\n1;",
        "switch(0){default:;default:;}",
    ].entries()) {
        for (const row of await prepare(
            "control-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "control-flow");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "control-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "break; import.source(class { accessor x = 'x' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("statement placement errors preserve parse phase and Annex B distinctions", async () => {
    for (const [index, source] of [
        "a:const x=1;",
        "while(false)function f(){}",
        "if(false)let [x]=[];",
        "function outer(){'use strict';a:function f(){}}",
    ].entries()) {
        for (const row of await prepare(
            "statement-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "declaration-statement");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "statement-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "a:const x=1; import.source(class { accessor x = 'x' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("expression grammar errors are certified before executing the body", async () => {
    for (const [index, source] of [
        "a??b||c;",
        "-2**3;",
        "({__proto__:1,__proto__:2});",
        "({x=1});",
        "function f(){'use strict';delete x}",
    ].entries()) {
        for (const row of await prepare(
            "expression-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "expression-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "expression-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "a??b||c; import.source(class { accessor x = 'x' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("super and new.target context errors preserve whole-source certification", async () => {
    for (const [index, source] of [
        "super.x;",
        "function f(){super()}",
        "class C{constructor(){super()}}",
        "class C extends B{constructor(){new super()}}",
        "({m(){function f(){super.x}}});",
        "()=>new.target;",
        "class C{[new.target](){}}",
    ].entries()) {
        for (const row of await prepare(
            "context-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "expression-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "context-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "super.x; import.source(class { accessor x = 'x' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("malformed numeric and escape tokens require complete-source grammar coverage", async () => {
    for (const [index, source] of [
        "1e+;",
        "0b2;",
        "1abc;",
        "'\\x';",
        "`\\u`;",
        "`a${1}\\8`;",
    ].entries()) {
        for (const row of await prepare(
            "token-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "token-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "token-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "'\\x'; import.source(class { accessor x = 'x' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
    for (const row of await prepare(
        "tagged-invalid-escape",
        "",
        "function tag(s){assert.sameValue(s[0],undefined)}tag`\\u`;",
    )) {
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
});

test("malformed identifier tokens cannot execute and retain unrelated scope vetoes", async () => {
    for (const [index, source] of [
        "var \\u0000;",
        "class C{# x;}",
        "class C{#\\u200D;}",
        "o.# x;",
    ].entries()) {
        for (const row of await prepare(
            "identifier-token-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "token-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "identifier-token-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "class C{# x;} class D{m(){return this.#missing}}",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("grammar boundaries retain ASI and resource-declaration distinctions", async () => {
    for (const [index, source] of [
        "x y;",
        "/x/ y;",
        "async function f(){await /x/ y;}",
        "class C{x y}",
        "({a:1 b:2});",
        "({g\\u0065t m(){}});",
        "class C{m(){super.#x}}",
    ].entries()) {
        for (const row of await prepare(
            "grammar-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "grammar-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "grammar-resource-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "x y; import.source(class { accessor x = 'resource' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
    for (const row of await prepare(
        "grammar-asi",
        "",
        "var using=1;using\nusing=2;assert.sameValue(using,2);",
    )) {
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
});

test("loop context errors distinguish for-of and for-await-of grammar", async () => {
    for (const [index, source] of [
        "for await(x of[]){}",
        "async function f(){for await(x in{}){}}",
        "async function f(){for await(;;){}}",
        "for(async of[]){}",
    ].entries()) {
        for (const row of await prepare(
            "loop-context-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "control-flow");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "loop-context-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "for await(x of[]){} import.source(class { accessor x = 'x' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
    for (const row of await prepare(
        "loop-context-valid",
        "",
        "var async;for((async) of[2]){}assert.sameValue(async,2);",
    )) {
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
});

test("for-in initializers execute only in sloppy code", async () => {
    for (const source of [
        "'use strict';print('must not run');for(var x=1 in{}){}",
        "print('must not run');class C{m(){for(var x=1 in{}){}}}",
    ]) {
        for (const row of await prepare(
            "strict-for-in-initializer",
            "negative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify(result));
            assert.equal(result.observation.result.ruleCode, "grammar-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "sloppy-for-in-initializer",
        "flags: [noStrict]",
        "var seen='';for(var x=(seen+='i',7) in(seen+=x,{a:1}))seen+=x;assert.sameValue(seen,'i7a');",
    )) {
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
    for (const row of await prepare(
        "for-in-initializer-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "'use strict';for(var x=import.source(class { accessor x = 'x' }) in{}){}",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("declaration grammar errors retain all loop-head expressions for auditing", async () => {
    for (const source of [
        "const x;",
        "var [x];",
        "let {x};",
        "for(var x,y of[]){}",
        "for(let x=1 in{}){}",
        "for(const [x]=[] of[]){}",
        "async function f(){for await(var [x]=[] of[]){}}",
    ]) {
        for (const row of await prepare(
            "declaration-grammar-error",
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify(result));
            assert.equal(result.observation.result.ruleCode, "grammar-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const source of [
        "for(var x=import.source(class { accessor x = 'x' }),y of[]){}",
        "let {x=import.source(class { accessor x = 'x' })};",
    ]) {
        for (const row of await prepare(
            "declaration-grammar-veto",
            "negative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            assert.equal((await executeTest(row, execution)).status, "unsupported");
        }
    }
});

test("string and comment boundaries are certified without executing malformed tokens", async () => {
    for (const source of [
        "'unfinished",
        "var x='a\nb';",
        'var x="a\rb";',
        "'dangling\\",
        "/*unfinished",
        "function f(){/*unfinished",
    ]) {
        for (const row of await prepare(
            "lexical-boundary-error",
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify(result));
            assert.equal(result.observation.result.ruleCode, "token-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const source of [
        "import.source(class { accessor x = 'x' });'unfinished",
        "'a\nb';import.source(class { accessor x = 'x' });",
        "function f(){import.source(class { accessor x = 'veto' });/*unfinished",
    ]) {
        for (const row of await prepare(
            "lexical-boundary-veto",
            "negative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            assert.equal((await executeTest(row, execution)).status, "unsupported");
        }
    }
});

test("object property grammar rejects private names and malformed methods before execution", async () => {
    for (const source of [
        "({#x(){}});",
        "({async *#x(){}});",
        "class C{#x;field={get #x(){}}}",
        "({1});",
        "({[x]});",
        "({get x:1});",
        "({*x:1});",
    ]) {
        for (const row of await prepare(
            "object-grammar-error",
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify(result));
            assert.equal(result.observation.result.ruleCode, "grammar-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "object-grammar-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "({#x(){import.source(class { accessor x = 'x' })}});",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("sloppy eval parameter conflicts occur during function initialization", async () => {
    for (const source of [
        "function f(a=eval('var a=42')){}f();",
        "var f=(a=eval('var a=42'))=>0;f();",
        "function* f(a=eval('var a=42')){}f();",
        "async function* f(a=eval('var a=42')){}f();",
    ]) {
        for (const row of await prepare(
            "eval-parameter-conflict",
            "flags: [noStrict]\nnegative:\n  phase: runtime\n  type: SyntaxError",
            source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify(result));
            assert.equal(result.observation.testBodyEvaluated, true);
        }
    }
    for (const row of await prepare(
        "eval-parameter-shadowing",
        "flags: [noStrict]",
        "function f(a=eval('var q=1'),read=()=>q){var q=2;assert.sameValue(read(),1);assert.sameValue(q,2)}f();",
    )) {
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
});

test("token auditing also traverses covered grammar errors", async () => {
    for (const source of ["'''", "const x;0x;", "({a:0x b:2});", "({#x(){}});'\\x';"]) {
        for (const row of await prepare(
            "mixed-token-grammar",
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify(result));
            assert.equal(result.observation.result.ruleCode, "token-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "mixed-token-grammar-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "const x;'\\x';import.source(class { accessor x = 'x' });",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("rest and destructuring errors retain parse-only provenance", async () => {
    for (const [index, source] of [
        "var [...x=[]]=[];",
        "var [...x,y]=[];",
        "var {...x,y}={};",
        "function f(...x,){}",
        "(...x=[])=>0;",
        "[f()]=[];",
        "([...x=[]])=>0;",
        "([...{x}=[]]=[])=>0;",
        "async({...x={}})=>0;",
    ].entries()) {
        for (const row of await prepare(
            "pattern-error-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not run');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify({ source, result }));
            assert.equal(result.observation.result.ruleCode, "pattern-syntax");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "pattern-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        "var [...x=import.source(class { accessor x = 'x' })]=[];",
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("Test262 print exposes synchronous output and preserves conversion and realm behavior", async () => {
    const rows = await prepare(
        "host-print",
        "",
        `
        var descriptor = Object.getOwnPropertyDescriptor(globalThis, 'print');
        assert.sameValue(descriptor.writable, true);
        assert.sameValue(descriptor.enumerable, false);
        assert.sameValue(descriptor.configurable, true);
        assert.sameValue(print.length, 1);
        var converted = 0;
        var message = { [Symbol.toPrimitive]: function(hint) {
            assert.sameValue(hint, 'string'); converted++; return 'root';
        }};
        var ignored = { toString: function() { throw new Test262Error('extra argument converted'); } };
        assert.sameValue(print(message, ignored), undefined);
        assert.sameValue(converted, 1);
        assert.throws(RangeError, function() { print({ toString: function() { throw new RangeError(); } }); });
        assert.throws(TypeError, function() { print(Symbol()); });
        var other = $262.createRealm();
        assert.sameValue(Object.getPrototypeOf(other.global.print), other.global.Function.prototype);
        other.global.print('child');
        print();
    `,
    );
    for (const row of rows) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, "pass", JSON.stringify(result));
        assert.equal(result.output.replaceAll("\r\n", "\n"), "root\nchild\nundefined\n");
    }
});

test("Test262 services preserve globals, realm identity, errors and buffer detachment", async () => {
    const rows = await prepare(
        "host-services",
        "",
        `
        assert.sameValue($262.global, globalThis);
        var other = $262.createRealm();
        assert.notSameValue(other.global, globalThis);
        assert.notSameValue(other.global.Object, Object);
        assert.sameValue(other.global.$262, other);
        assert.sameValue(other.evalScript('var answer = 40; let lexical = 2; answer + lexical;'), 42);
        assert.sameValue(other.global.answer, 40);
        assert.sameValue(other.evalScript('lexical += 1; lexical'), 3);
        assert.sameValue(other.global.lexical, undefined);
        assert.sameValue(typeof answer, 'undefined');
        assert.sameValue(other.evalScript('this'), other.global);
        assert.throws(other.global.TypeError, function() { other.evalScript('throw new TypeError()'); });
        assert.throws(other.global.SyntaxError, function() { other.evalScript('return 1'); });
        assert.throws(other.global.SyntaxError, function() { other.evalScript('let lexical;'); });
        assert.sameValue(other.evalScript('var third = $262.createRealm(); third.evalScript("6 * 7")'), 42);
        assert.sameValue(other.evalScript.call(null, 'answer'), 40);
        var buffer = new ArrayBuffer(8), view = new Uint8Array(buffer), data = new DataView(buffer);
        view[0] = 42;
        assert.throws(TypeError, function() { $262.detachArrayBuffer(buffer, 1); });
        assert.sameValue(view[0], 42);
        assert.sameValue(other.detachArrayBuffer(buffer), undefined);
        assert.sameValue(buffer.byteLength, 0);
        assert.sameValue(view.length, 0);
        assert.throws(TypeError, function() { data.getUint8(0); });
        assert.sameValue($262.detachArrayBuffer(buffer), undefined);
        assert.throws(TypeError, function() { $262.detachArrayBuffer({}); });
        assert.throws(other.global.TypeError, function() { other.detachArrayBuffer({}); });
        var shared = new SharedArrayBuffer(2);
        var frozen = new Uint8Array([11, 17]).buffer.transferToImmutable();
        assert.throws(TypeError, function() { $262.detachArrayBuffer(shared); });
        assert.throws(other.global.TypeError, function() { other.detachArrayBuffer(frozen); });
        assert.sameValue(shared.byteLength, 2);
        assert.sameValue(new Uint8Array(frozen)[1], 17);
    `,
    );
    for (const row of rows) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, "pass", JSON.stringify(result));
    }
});

test("Test262 IsHTMLDDA preserves object identity, callability and Annex B coercion", async () => {
    const current = await readPolicy();
    const features = ["IsHTMLDDA"];
    assert.equal(skipReason({ flags: [], features }, "test/annexB/is-html-dda.js", current), null);
    const rows = await prepare(
        "host-is-html-dda",
        "features: [IsHTMLDDA]",
        `
        var dda = $262.IsHTMLDDA;
        var other = $262.createRealm().IsHTMLDDA;
        assert.sameValue(dda(), null);
        assert.sameValue(dda(""), null);
        assert.sameValue(Reflect.apply(dda, {}, []), null);
        assert.throws(TypeError, function() { new dda(); });
        assert.sameValue(typeof dda, "undefined");
        assert.sameValue(Boolean(dda), false);
        assert.sameValue(dda || 3, 3);
        assert.sameValue(dda && 3, dda);
        assert.sameValue(dda ?? 3, dda);
        assert.sameValue(dda?.(), null);
        assert.sameValue(Object(dda), dda);
        assert.sameValue(dda === undefined, false);
        assert.sameValue(Object.is(dda, null), false);
        assert.sameValue(dda == other, false);
        assert.sameValue(dda == dda, true);
        assert.sameValue(typeof other, "undefined");
        assert.sameValue(Boolean(other), false);
        assert.sameValue(new Set([dda, other, null, undefined]).size, 4);
        var proxy = new Proxy(dda, {});
        assert.sameValue(typeof proxy, "function");
        assert.sameValue(Boolean(proxy), true);
        assert.sameValue(proxy == null, false);
        assert.sameValue(proxy(), null);
        assert.sameValue(Boolean(Object.create(dda)), true);
        var conversions = 0;
        dda[Symbol.toPrimitive] = function() { conversions++; return 42; };
        assert.sameValue(null == dda && dda == undefined, true);
        assert.sameValue(dda == null && undefined == dda, true);
        assert.sameValue(conversions, 0);
        assert.sameValue(dda == 42, true);
        assert.sameValue(conversions, 1);
        `,
    );
    assert.equal(rows.length, 2);
    for (const row of rows) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, "pass", JSON.stringify(result));
    }
});

test("the non-blocking profile runs Atomics and keeps agent services separate", async () => {
    const current = await readPolicy();
    const features = ["SharedArrayBuffer", "Atomics"];
    const path = "test/built-ins/Atomics/wait/cannot-block.js";
    assert.equal(skipReason({ flags: [], features }, path, current), null);
    assert.equal(skipReason({ flags: ["CanBlockIsFalse"], features }, path, current), null);
    assert.equal(
        skipReason({ flags: ["CanBlockIsTrue"], features }, path, current),
        "profile:CanBlockIsTrue",
    );
    assert.equal(needsUnsupportedHost("$262.agent.start('');", false), true);
    const rows = await prepare(
        "non-blocking",
        "features: [SharedArrayBuffer, Atomics]\nflags: [CanBlockIsFalse]",
        `var view = new Int32Array(new SharedArrayBuffer(4));
        assert.sameValue(Atomics.add(view, 0, 42), 0);
        assert.throws(TypeError, function() { Atomics.wait(view, 0, 42, 0); });
        assert.sameValue(Atomics.load(view, 0), 42);`,
    );
    assert.equal(rows.length, 2);
    for (const row of rows) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, "pass", JSON.stringify(result));
    }
});

test("Test262 generated source provenance survives uncaught throws and queued jobs", async () => {
    const cases = [
        [
            "host-throw",
            "negative:\n  phase: runtime\n  type: TypeError",
            "$262.createRealm().evalScript('throw new TypeError()')",
        ],
        [
            "host-function",
            "negative:\n  phase: runtime\n  type: RangeError",
            "$262.createRealm().evalScript('(function(){throw new RangeError()})')()",
        ],
        [
            "host-jobs",
            "flags: [async]",
            "var other = $262.createRealm(); other.global.done = $DONE; other.evalScript('Promise.resolve().then(function(){ done(); });');",
        ],
        [
            "guest-eval-source",
            "negative:\n  phase: runtime\n  type: TypeError",
            "$262.createRealm().global.eval('throw new TypeError()');",
        ],
        [
            "guest-function-source",
            "negative:\n  phase: runtime\n  type: RangeError",
            "$262.createRealm().global.Function('throw new RangeError()')();",
        ],
        [
            "nested-guest-eval",
            "negative:\n  phase: runtime\n  type: TypeError",
            "eval('eval(\"throw new TypeError()\")');",
        ],
        [
            "host-from-eval",
            "negative:\n  phase: runtime\n  type: TypeError",
            "eval('$262.evalScript(\"throw new TypeError()\")');",
        ],
    ];
    for (const [name, metadata, source] of cases) {
        for (const row of await prepare(name, metadata, source)) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", JSON.stringify(result));
            assert.throws(() =>
                parseScriptDriverResult(
                    Buffer.from(JSON.stringify(result.observation)),
                    createBinding(row, defaultLimits),
                ),
            );
        }
    }
});

test("host registration decoder rejects forged parents, realms, sources and locations", async () => {
    const [row] = await prepare(
        "host-protocol",
        "negative:\n  phase: runtime\n  type: TypeError",
        "$262.createRealm().evalScript('throw new TypeError()');",
    );
    const result = await executeTest(row, execution);
    assert.equal(result.status, "pass");
    const binding = createBinding(row, defaultLimits);
    const child = {
        ...result.observation,
        nonce: binding.nonce,
        requestSha256: binding.requestSha256,
    };
    for (const mutate of [
        (value) => {
            value.host.realms[0].id = "test";
        },
        (value) => {
            value.host.sources[0].id = row.inputs[0].unit.id;
        },
        (value) => {
            value.host.sources[0].parent.unitId = value.host.sources[0].id;
        },
        (value) => {
            value.host.sources[0].parent.location.line = 999999;
        },
        (value) => {
            value.source.realmId = "unknown";
        },
        (value) => {
            value.source.location.line = 999999;
        },
    ]) {
        const invalid = structuredClone(child);
        mutate(invalid);
        assert.throws(
            () => parseScriptDriverResult(Buffer.from(JSON.stringify(invalid)), binding, true),
            /protocol/,
        );
    }
});

test("Test262 nested scripts share execution and source limits", async () => {
    for (const [name, source, reason] of [
        ["host-steps", "$262.evalScript('while(true){}');", "steps"],
        [
            "host-recursion",
            "$262.evalScript('function f(){ $262.evalScript(\"f()\"); } f();');",
            "calls",
        ],
        ["host-source", "$262.evalScript(' '.repeat(100001));", "source-units"],
        ["host-realms", "while(true) { $262.createRealm(); }", "steps"],
    ]) {
        for (const row of await prepare(name, "", source)) {
            const run =
                name === "host-source"
                    ? { ...execution, limits: { ...defaultLimits, steps: 1000000 } }
                    : execution;
            const result = await executeTest(row, run);
            assert.equal(result.status, "resource-limit", JSON.stringify(result));
            assert.equal(result.reason, reason);
        }
    }
});

test("metadata expands both modes; fixtures are not standalone tests", async () => {
    const rows = await prepare("variants", "", "assert.sameValue(1, 1);");
    assert.deepEqual(
        rows.map((row) => row.variant),
        ["non-strict", "strict"],
    );
    assert.equal(rows[0].inputs.length, 3);
    assert.ok(rows[1].inputs.at(-1).text.startsWith('"use strict";\n'));
    assert.equal(rows[0].inputs[0], rows[1].inputs[0]);
    await writeFile(join(corpus, "test/ignored_FIXTURE.js"), "");
    assert.ok(!(await discoverTests(corpus)).some((path) => path.includes("_FIXTURE")));
});

test("raw tests receive no harness; unsupported profiles retain variants", async () => {
    const raw = await prepare("raw", "flags: [raw]", "1;");
    assert.equal(raw[0].inputs.length, 1);
    assert.equal(raw[0].variant, "raw");
    const skipped = await prepare("skip", "features: [WeakRef]", "new WeakRef({});");
    assert.equal(skipped.length, 2);
    assert.ok(skipped.every((row) => row.status === "skip" && row.reason.includes("WeakRef")));
    const module = await prepare("module", "flags: [module]", "export default 1;");
    assert.equal(module[0].variant, "module");
    assert.equal(module[0].status, undefined);
    assert.equal(module[0].inputs.length, 3);
    assert.equal(
        skipReason({ flags: [], features: ["unknown-new-feature"] }, "test/a.js", policy),
        null,
    );
});

test("bad metadata and missing includes are input errors, never skips", async () => {
    const bad = await prepare("bad", "flags: [onlyStrict, noStrict]", "");
    assert.equal(bad[0].status, "input-error");
    const missing = await prepare("missing", "includes: [missing.js]", "");
    assert.equal(missing.length, 2);
    assert.ok(missing.every((row) => row.status === "input-error"));
    const traversal = await prepare("traversal", "includes: [../test/raw.js]", "");
    assert.equal(traversal[0].status, "input-error");
});

test("async planning loads completion before includes and retains unsupported host skips", async () => {
    await writeFile(
        join(corpus, "harness/async-helper.js"),
        "assert.sameValue(typeof $DONE, 'function');",
    );
    const rows = await prepare(
        "async-plan",
        "flags: [async]\nincludes: [async-helper.js]",
        "$DONE();",
    );
    assert.deepEqual(
        rows[0].inputs.map((input) => input.unit.path),
        [
            "harness/assert.js",
            "harness/sta.js",
            "harness/doneprintHandle.js",
            "harness/async-helper.js",
            "test/async-plan.js",
        ],
    );
    for (const row of rows) {
        assert.equal(row.async, true);
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
    for (const [name, flags, source, reason] of [
        [
            "async-host",
            "[async]",
            "$262.agent.start(''); $DONE();",
            "profile:test262-host-services",
        ],
        ["unflagged-done", "[]", "$DONE();", "profile:test262-host-services"],
        ["async-module", "[async, module]", "$DONE();", null],
        ["async-agent", "[async, CanBlockIsTrue]", "$DONE();", "profile:CanBlockIsTrue"],
    ]) {
        const skipped = await prepare(name, `flags: ${flags}`, source);
        if (reason === null) {
            assert.equal(skipped.length, 1);
            assert.equal(skipped[0].status, undefined);
            assert.equal(skipped[0].inputs.length, 4);
            continue;
        }
        assert.ok(
            skipped.every((row) => row.status === "skip" && row.reason === reason),
            name,
        );
    }
});

test("async driver requires exactly one success and drains jobs through completion", async () => {
    const cases = [
        ["sync-done", "$DONE();", "pass"],
        ["promise-done", "Promise.resolve().then(function(){ $DONE(); });", "pass"],
        ["await-done", "async function f(){ await 1; await 2; } f().then($DONE, $DONE);", "pass"],
        ["falsy-done", "$DONE(false);", "pass"],
        ["failure", "$DONE(new Test262Error('failed'));", "fail", "reported-failure"],
        ["primitive-failure", "$DONE('failed');", "fail", "reported-failure"],
        [
            "rejected",
            "Promise.reject(new Test262Error('failed')).then($DONE, $DONE);",
            "fail",
            "reported-failure",
        ],
        ["duplicate", "$DONE(); $DONE();", "fail", "duplicate-completion"],
        [
            "later-duplicate",
            "$DONE(); Promise.resolve().then($DONE);",
            "fail",
            "duplicate-completion",
        ],
        [
            "later-failure",
            "$DONE(); Promise.resolve().then(function(){ $DONE('late'); });",
            "fail",
            "reported-failure",
        ],
        [
            "failure-then-success",
            "$DONE('early'); Promise.resolve().then($DONE);",
            "fail",
            "reported-failure",
        ],
        ["missing", "Promise.resolve(1);", "fail", "missing-completion"],
        ["pending", "new Promise(function(){}).then($DONE);", "fail", "missing-completion"],
        ["sync-throw", "$DONE(); throw new Test262Error('late');", "fail"],
        ["failure-format-throw", "$DONE({ get name(){ throw new TypeError(); }});", "fail"],
        [
            "print-protocol",
            "print({toString:function(){return 'Test262:AsyncTestComplete';}});",
            "pass",
        ],
        ["unrelated-print", "print('diagnostic');", "fail", "missing-completion"],
        [
            "late-job-throw",
            `
            var p = Promise.resolve();
            p.constructor = { [Symbol.species]: function(executor) {
                executor(function(){ throw new TypeError('job failure'); }, function(){});
            }};
            p.then(function(){});
            $DONE();`,
            "fail",
            "job-throw",
        ],
        [
            "late-limit",
            "$DONE(); Promise.resolve().then(function(){ while(true){} });",
            "resource-limit",
            "steps",
        ],
        [
            "job-cycle",
            "$DONE(); function again(){ Promise.resolve().then(again); } again();",
            "resource-limit",
            "steps",
        ],
    ];
    for (const [name, source, status, reason] of cases) {
        const rows = await prepare(`async-${name}`, "flags: [async]", source);
        for (const row of rows) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, status, name + JSON.stringify(result));
            if (reason !== undefined) {
                assert.equal(result.reason, reason, name);
            }
        }
    }
});

test("async completion does not hide harness errors or satisfy negative expectations", async () => {
    await writeFile(join(corpus, "harness/async-broken.js"), "$DONE(); throw new TypeError();");
    const broken = await prepare(
        "async-broken",
        "flags: [async]\nincludes: [async-broken.js]",
        "$DONE();",
    );
    assert.equal((await executeTest(broken[0], execution)).status, "harness-error");
    await writeFile(
        join(corpus, "harness/async-queued.js"),
        "Promise.resolve().then(function(){ $DONE('harness job'); });",
    );
    const queued = await prepare(
        "async-queued",
        "flags: [async]\nincludes: [async-queued.js]",
        "$DONE();",
    );
    assert.equal((await executeTest(queued[0], execution)).reason, "reported-failure");
    for (const [name, negative, source, status] of [
        ["parse", "parse", "return; $DONE('must not run');", "pass"],
        ["runtime", "runtime", "$DONE(new SyntaxError());", "fail"],
        ["missing-negative", "runtime", "Promise.resolve();", "fail"],
    ]) {
        const rows = await prepare(
            `async-negative-${name}`,
            `flags: [async]\nnegative:\n  phase: ${negative}\n  type: SyntaxError`,
            source,
        );
        for (const row of rows) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, status, JSON.stringify(result));
            if (negative === "parse") {
                assert.equal(result.observation.testBodyEvaluated, false);
            }
        }
    }
});

test("async failure diagnostics preserve the first report and bound guest text", async () => {
    const rows = await prepare(
        "async-diagnostic",
        "flags: [async]",
        "$DONE('x'.repeat(5000)); $DONE('second');",
    );
    const result = await executeTest(rows[0], execution);
    assert.equal(result.status, "fail");
    assert.equal(result.reason, "reported-failure");
    const diagnostic = result.observation.result.diagnostic;
    assert.equal(diagnostic.length, 1000);
    assert.ok(diagnostic.startsWith("Test262:AsyncTestFailure:Test262Error: xxx"));
    assert.ok(!diagnostic.includes("second"));
});

test("async results are bound to the requested action and validate failure provenance", async () => {
    const rows = await prepare("async-protocol", "flags: [async]", "1;");
    const row = rows[0];
    const result = await executeTest(row, execution);
    const binding = createBinding(row, defaultLimits);
    const child = {
        ...result.observation,
        nonce: binding.nonce,
        requestSha256: binding.requestSha256,
    };
    const encode = (value) => Buffer.from(JSON.stringify(value));
    assert.equal(
        parseScriptDriverResult(encode(child), binding, true).result.reasonCode,
        "missing-completion",
    );
    const sync = createBinding({ ...row, async: false }, defaultLimits);
    assert.throws(
        () =>
            parseScriptDriverResult(
                encode({
                    ...child,
                    nonce: sync.nonce,
                    requestSha256: sync.requestSha256,
                }),
                sync,
                true,
            ),
        /protocol/,
    );
    assert.throws(
        () =>
            parseScriptDriverResult(
                encode({
                    ...child,
                    result: { kind: "async-failure", reasonCode: "job-throw" },
                }),
                binding,
                true,
            ),
        /protocol/,
    );
});

test("current corpus raw modules and CR-only metadata preserve source bytes", async () => {
    const module = await prepare("raw-module", "flags: [module, raw]", "#!");
    assert.equal(module[0].status, undefined);
    assert.equal(module[0].variant, "module");
    assert.equal(module[0].inputs.length, 1);
    assert.ok(module[0].inputs[0].text.endsWith("#!"));
    const text = "/*---\rdescription: CR-only source\rflags: [noStrict]\r---*/\r1;";
    await writeFile(join(corpus, "test/cr.js"), text);
    const rows = await store.prepare("test/cr.js", policy);
    assert.equal(rows[0].inputs.at(-1).text, text);
});

test("real driver retains assertions, negative type/phase and Realm isolation", async () => {
    const controls = await checkHarness(store, execution, true);
    assert.ok(
        controls.every((control) => control.status === "pass"),
        JSON.stringify(controls),
    );
    const cases = [
        ["positive", "", "assert.sameValue(1 + 1, 2);", "pass"],
        ["assertion", "", "assert.sameValue(1, 2);", "fail"],
        [
            "negative",
            "negative:\n  phase: runtime\n  type: TypeError",
            "throw new TypeError();",
            "pass",
        ],
        [
            "wrong-type",
            "negative:\n  phase: runtime\n  type: TypeError",
            "throw new RangeError();",
            "fail",
        ],
        [
            "engine-reference-error",
            "negative:\n  phase: runtime\n  type: ReferenceError",
            "missingBinding;",
            "pass",
        ],
        [
            "engine-type-error",
            "negative:\n  phase: runtime\n  type: TypeError",
            "null.value;",
            "pass",
        ],
        ["parse", "negative:\n  phase: parse\n  type: SyntaxError", "return;", "pass"],
        [
            "wrong-phase",
            "negative:\n  phase: parse\n  type: SyntaxError",
            "throw new SyntaxError();",
            "fail",
        ],
        ["isolated", "", "assert.sameValue(typeof leaked, 'undefined'); var leaked = 1;", "pass"],
    ];
    for (const [name, frontmatter, source, expected] of cases) {
        const rows = await prepare(name, frontmatter, source);
        const results = await mapConcurrent(rows, 2, (row) => executeTest(row, execution));
        assert.deepEqual(
            results.map((result) => result.status),
            [expected, expected],
            name + JSON.stringify(results),
        );
    }
});

test("harness errors and unsupported diagnostics cannot satisfy negative tests", async () => {
    await writeFile(join(corpus, "harness/broken.js"), "throw new TypeError();");
    const rows = await prepare(
        "broken-harness",
        "includes: [broken.js]\nnegative:\n  phase: runtime\n  type: TypeError",
        "throw new TypeError();",
    );
    const result = await executeTest(rows[0], execution);
    assert.equal(result.status, "harness-error");
    assert.equal(
        classifyResult(
            {
                operation: { stage: "test" },
                result: { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            },
            { phase: "parse", type: "SyntaxError" },
        ).status,
        "unsupported",
    );
});

test("transport distinguishes timeout, crash, output cap, spawn error and cancellation", async () => {
    const script = join(directory, "transport.mjs");
    await writeFile(
        script,
        `
const mode = process.argv[2];
if (mode === "hang") setInterval(() => {}, 1000);
if (mode === "crash") process.exitCode = 7;
if (mode === "output") process.stdout.write("x".repeat(10000));
`,
    );
    for (const [mode, expected] of [
        ["hang", "timeout"],
        ["crash", "crash"],
        ["output", "output-limit"],
    ]) {
        const result = await runProcess(process.execPath, [script, mode], {
            wallMs: 500,
            outputBytes: 100,
        });
        assert.equal(result.status, expected);
        assert.ok(result.output.length <= 100);
    }
    const absent = await runProcess(join(directory, "missing.exe"), [], defaultLimits);
    assert.equal(absent.status, "harness-error");
    const controller = new AbortController();
    controller.abort();
    const cancelled = await runProcess(
        process.execPath,
        [script, "hang"],
        defaultLimits,
        controller.signal,
    );
    assert.equal(cancelled.status, "cancelled");
});

test("missing and malformed result files fail closed", async () => {
    const rows = await prepare("protocol", "flags: [raw]", "1;");
    const script = join(directory, "bad-driver.mjs");
    await writeFile(
        script,
        "import {writeFileSync} from 'node:fs'; writeFileSync(process.argv[7], '{}');",
    );
    const malformed = await executeTest(rows[0], {
        ...execution,
        command: process.execPath,
        prefix: [script],
    });
    assert.equal(malformed.status, "harness-error");
    await writeFile(script, "");
    const missing = await executeTest(rows[0], {
        ...execution,
        command: process.execPath,
        prefix: [script],
    });
    assert.equal(missing.status, "harness-error");
});

test("a valid result cannot override a later crash or output overflow", async () => {
    const rows = await prepare("late-fault", "flags: [raw]", "1;");
    const script = join(directory, "late-fault.mjs");
    const delegate = `import {spawnSync} from 'node:child_process';
spawnSync(${JSON.stringify(execution.command)}, ${JSON.stringify(execution.prefix)}.concat(process.argv.slice(2)), {stdio:'inherit'});`;
    for (const [fault, status] of [
        ["process.exitCode = 7;", "crash"],
        ["process.stdout.write('x'.repeat(10000));", "output-limit"],
    ]) {
        await writeFile(script, delegate + fault);
        const result = await executeTest(rows[0], {
            ...execution,
            command: process.execPath,
            prefix: [script],
            limits: { ...defaultLimits, outputBytes: 100 },
        });
        assert.equal(result.status, status);
    }
});

test("summary keeps denominators and CLI rejects invalid scheduling controls", () => {
    assert.deepEqual(
        summarize([{ status: "pass" }, { status: "skip" }, { status: "unsupported" }]),
        {
            selected: 3,
            knownVariants: 3,
            unknownVariantFiles: 0,
            counts: { pass: 1, skip: 1, unsupported: 1 },
            exitCode: 1,
        },
    );
    assert.equal(summarize([{ status: "crash" }]).exitCode, 2);
    assert.equal(summarize([{ status: "input-error", variant: null }]).unknownVariantFiles, 1);
    assert.equal(summarize([{ status: "pass" }, { status: "skip" }]).exitCode, 0);
    for (const args of [
        ["--jobs", "0"],
        ["--jobs", "1.5"],
        ["--timeout", "Infinity"],
        ["--oops"],
    ]) {
        assert.throws(() => options(args));
    }
});

test("binding identifier certification respects strictness, context, and complete-source vetoes", async () => {
    const invalid = [
        '"use strict"; var eval;',
        'function arguments(){ "use strict"; }',
        'function f(eval){ "use strict"; }',
        '"use strict"; try {} catch (arguments) {}',
        '"use strict"; eval = 1;',
        '"use strict"; ++arguments;',
        "class C { field = arguments; }",
        "let let;",
        "const { x: let } = {};",
        "var enum;",
        "function f(if) {}",
        "function* g(yield) {}",
        "async function f(await) {}",
        "async await => 0;",
        "async (await) => 0;",
        "class C { static { var await; } }",
    ];
    for (const [index, source] of invalid.entries()) {
        for (const row of await prepare(
            "binding-invalid-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", source + JSON.stringify(result));
            assert.equal(result.observation.testBodyEvaluated, false);
        }
    }
    const valid = [
        "var eval = 1, arguments = 2, yield = 3, await = 4; assert.sameValue(eval + arguments + yield + await, 10);",
        "function f(eval, arguments) { return eval + arguments; } assert.sameValue(f(1,2),3);",
        "var let = 1; let = 2; assert.sameValue(let,2);",
        "async function f() { function g(await) { return await; } return g(1); }",
        "function* f() { function g(yield) { return yield; } return g(1); }",
        "class C { field = function() { return arguments; }; }",
    ];
    for (const [index, source] of valid.entries()) {
        for (const row of await prepare("binding-valid-" + index, "flags: [noStrict]", source)) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", source + JSON.stringify(result));
        }
    }
    for (const [index, source] of [
        'var enum; import.source(class { accessor x = "x" });',
        '"use strict"; var eval; @',
        "async (await) => 0; import.source(class { accessor x = 'uncovered-expression' });",
        "var enum; let x; let x;",
    ].entries()) {
        for (const row of await prepare(
            "binding-veto-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            assert.equal((await executeTest(row, execution)).status, "unsupported", source);
        }
    }
});

test("declaration conflict certification preserves scope boundaries and sloppy Annex B", async () => {
    const invalid = [
        "let x; let x;",
        "const x = 1; var x;",
        "var x; class x {}",
        "{ let x; { var x; } }",
        "function f(x) { let x; }",
        "function f({x}) { const x = 1; }",
        "switch (0) { case 0: let x; break; case 1: let x; }",
        "for (let x = 0; false;) { var x; }",
        "for (let x of []) { var x; }",
        "class C { static { let x; var x; } }",
        "{ async function f() {} function f() {} }",
    ];
    for (const [index, source] of invalid.entries()) {
        for (const row of await prepare(
            "conflict-invalid-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", source + JSON.stringify(result));
            assert.equal(result.observation.testBodyEvaluated, false);
        }
    }
    const valid = [
        "var x; var x;",
        "let x; { let x; }",
        "let x; function f() { var x; }",
        "function f(x) { var x; }",
        "switch (0) { case 0: { let x; } break; case 1: { let x; } }",
        "try { throw 1; } catch (x) { var x; }",
        "for (let x of []) {} var x;",
        "class C { static { let x; } static { var x; } }",
    ];
    for (const [index, source] of valid.entries()) {
        for (const row of await prepare("conflict-valid-" + index, "", source)) {
            assert.equal((await executeTest(row, execution)).status, "pass", source);
        }
    }
    const duplicateFunctions =
        "{ function f() { return 1; } function f() { return 2; } assert.sameValue(f(), 2); } assert.sameValue(f(), 2);";
    for (const row of await prepare(
        "conflict-sloppy-block",
        "flags: [noStrict]",
        duplicateFunctions,
    )) {
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
    for (const row of await prepare(
        "conflict-strict-block",
        "flags: [onlyStrict]\nnegative:\n  phase: parse\n  type: SyntaxError",
        duplicateFunctions,
    )) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, "pass");
        assert.equal(result.observation.testBodyEvaluated, false);
    }
    for (const [index, source] of [
        'let x; let x; import.source(class { accessor x = "x" });',
        "let x; let x; @",
        '{ function f() {} function f() {} } import.source(class { accessor x = "veto" });',
        "let x; let x; try {} catch (e) { let e; }",
    ].entries()) {
        for (const row of await prepare(
            "conflict-veto-" + index,
            "flags: [noStrict]\nnegative:\n  phase: parse\n  type: SyntaxError",
            source,
        )) {
            assert.equal((await executeTest(row, execution)).status, "unsupported", source);
        }
    }
});

test("class early errors retain parse-only provenance and complete-source vetoes", async () => {
    const invalid = [
        "class C { constructor(){} constructor(){} }",
        "class C { async constructor(){} }",
        "class C { static prototype(){} }",
        "class C { constructor = print('must not execute'); }",
        "class C { static constructor; }",
    ];
    for (const [index, source] of invalid.entries()) {
        for (const row of await prepare(
            "class-invalid-" + index,
            "negative:\n  phase: parse\n  type: SyntaxError",
            "print('must not execute');" + source,
        )) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "pass", source + JSON.stringify(result));
            assert.equal(result.observation.result.ruleCode, "class-definition");
            assert.equal(result.observation.testBodyEvaluated, false);
            assert.equal(result.output, "");
        }
    }
    for (const row of await prepare(
        "class-veto",
        "negative:\n  phase: parse\n  type: SyntaxError",
        'class C {constructor;} import.source(class { accessor x = "x" });',
    )) {
        assert.equal((await executeTest(row, execution)).status, "unsupported");
    }
});

test("Proxy integrates with prototype lookup, receivers, array brands, JSON and realms", async () => {
    const source = `
        var events = [], target = {x: 1};
        var proxy = new Proxy(target, {
            get: function(t,k,r) { events.push('get:'+k); return Reflect.get(t,k,r); },
            has: function(t,k) { events.push('has:'+k); return Reflect.has(t,k); },
            set: function(t,k,v,r) { events.push('set:'+k); return Reflect.set(t,k,v,r); }
        });
        var child = Object.create(proxy);
        assert.sameValue(child.x, 1); assert.sameValue('x' in child, true);
        child.x = 2; assert.sameValue(target.x, 1); assert.sameValue(child.x, 2);
        assert.sameValue(events.join(','), 'get:x,has:x,set:x');
        var receiverEvents = [];
        var receiver = new Proxy({}, {
            getOwnPropertyDescriptor: function(t,k) { receiverEvents.push('own'); return Reflect.getOwnPropertyDescriptor(t,k); },
            defineProperty: function(t,k,d) { receiverEvents.push('define'); return Reflect.defineProperty(t,k,d); }
        });
        assert.sameValue(Reflect.set(proxy, 'x', 3, receiver), true);
        assert.sameValue(receiverEvents.join(','), 'own,define');
        assert.sameValue(receiver.x, 3);
        var array = new Proxy([1,2], {});
        assert.sameValue(Array.isArray(array), true);
        assert.sameValue(Object.prototype.toString.call(array), '[object Array]');
        assert.sameValue(JSON.stringify(array), '[1,2]');
        assert.sameValue([array].flat().join(','), '1,2');
        assert.sameValue([0].concat(array).join(','), '0,1,2');
        assert.sameValue(JSON.stringify({a:1,b:2}, new Proxy(['b'], {})), '{"b":2}');
        var revoked = Proxy.revocable([], {}); revoked.revoke(); revoked.revoke();
        assert.throws(TypeError, function(){ Array.isArray(revoked.proxy); });
        assert.throws(TypeError, function(){ Object.prototype.toString.call(revoked.proxy); });
        var speciesCalls = 0, dead = Proxy.revocable(function(){}, {}); dead.revoke();
        var speciesConstructor = new Proxy(dead.proxy, {get: function(t,k){ speciesCalls++; return Array; }});
        var speciesArray = []; speciesArray.constructor = speciesConstructor;
        assert.throws(TypeError, function(){speciesArray.map(function(x){return x;});});
        assert.sameValue(speciesCalls, 0);
        var frozen = new Proxy({a: 1}, {}); Object.freeze(frozen);
        assert.sameValue(Object.isFrozen(frozen), true);
        var other = $262.createRealm();
        var foreignConstructor = other.evalScript("(function Foreign(){})");
        var ctor = new Proxy(foreignConstructor, { get: function(t,k,r){ return k === 'prototype' ? 0 : Reflect.get(t,k,r); } });
        var instance = Reflect.construct(Object, [], ctor);
        assert.sameValue(Object.getPrototypeOf(instance), other.global.Object.prototype);
        var callable = new Proxy(function(x){return this.a+x;}, {});
        assert.sameValue(callable.bind({a:2}, 3)(), 5);
        var rev = Proxy.revocable(function(){}, {}); rev.revoke();
        assert.sameValue(typeof rev.proxy, 'function');
        assert.sameValue(typeof Function.prototype.toString.call(rev.proxy), 'string');
        assert.throws(TypeError, function(){ rev.proxy(); });
        assert.throws(TypeError, function(){ new rev.proxy(); });
        var during;
        during = Proxy.revocable({x:7}, {get get(){during.revoke();return undefined;}});
        assert.sameValue(during.proxy.x, 7);
        assert.throws(TypeError, function(){during.proxy.x;});
    `;
    for (const row of await prepare("proxy-integration", "", source)) {
        const result = await executeTest(row, execution);
        assert.equal(result.status, "pass", JSON.stringify(result));
    }
});

test("Proxy forwarding and cyclic handlers stay within the shared evaluation budget", async () => {
    for (const [index, source] of [
        "var p={};for(var i=0;i<300;i++)p=new Proxy(p,{});p.x;",
        "var h={};var p=new Proxy({},h);Object.setPrototypeOf(h,p);p.x;",
        "var p=function(){};for(var i=0;i<300;i++)p=new Proxy(p,{});new p();",
    ].entries()) {
        for (const row of await prepare("proxy-depth-" + index, "", source)) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, "resource-limit", JSON.stringify(result));
            assert.equal(result.observation.result.guardCode, "evaluation-depth");
        }
    }
});
