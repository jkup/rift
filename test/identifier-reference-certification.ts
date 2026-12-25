import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { observeScripts } from "../src/host/script-observation.js";

function rejected(text: string): void {
    let effects = 0;
    const realm = new Realm((_line: string) => {
        effects++;
    }, "script");
    const unit = { id: "reference", text };
    const prepared = prepareBoundedScript(unit, realm);
    check(
        prepared.kind === "blocked" &&
            prepared.rejection.kind === "syntax-error" &&
            prepared.rejection.ruleCode === "restricted-identifier",
        "certified reference: " + text,
    );
    check(effects === 0, "preparation has no effects");
    const publicPlan = parseBoundedScriptDeclarationPlan(unit);
    check(
        publicPlan.kind === "blocked" && publicPlan.rejection.kind === "unsupported-syntax",
        "public planner remains non-certifying: " + text,
    );
}

const reserved = [
    "break",
    "case",
    "catch",
    "class",
    "const",
    "continue",
    "debugger",
    "default",
    "delete",
    "do",
    "else",
    "enum",
    "export",
    "extends",
    "false",
    "finally",
    "for",
    "function",
    "if",
    "import",
    "in",
    "instanceof",
    "new",
    "null",
    "return",
    "super",
    "switch",
    "this",
    "throw",
    "true",
    "try",
    "typeof",
    "var",
    "void",
    "while",
    "with",
];
let negatives = 0;
for (const name of reserved) {
    const escaped = "\\u" + name.charCodeAt(0).toString(16).padStart(4, "0") + name.slice(1);
    for (const text of [
        "console.log('no effect'); void " + escaped + ";",
        "({" + name + "});",
        "({" + escaped + "});",
        "function f(){return " + escaped + ";}",
        name + ":;",
        escaped + ":;",
    ]) {
        rejected(text);
        rejected('"use strict";' + text);
        negatives += 2;
    }
}
for (const text of [
    "enum;",
    "var x=enum;",
    "async function f(){void \\u0061wait;}",
    "function* f(){void \\u0079ield;}",
    "async function f(){return {await};}",
    "function* f(){return {yield};}",
    "class C { static { void \\u0061wait; } }",
    "async function f(){void await;}",
    "function* f(){void yield;}",
    "async function f(x=await){}",
    "function* f(x=yield){}",
    "async function f(){await:;} ",
    "function* f(){yield:;}",
    "async function f(){\\u0061wait:;}",
    "function* f(){\\u0079ield:;}",
]) {
    rejected(text);
    negatives++;
}
check(negatives === 447, "negative denominator");

for (const invalid of ["enum;", "void \\u0074rue;", "({false});"]) {
    for (const unsupported of [
        'import source x from "x"; class Veto { accessor x }',
        'import.source(class { accessor x = "x" });',
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "(".repeat(300) + "0" + ")".repeat(300) + ";",
    ]) {
        for (const text of [invalid + unsupported, unsupported + invalid]) {
            const result = prepareBoundedScript(
                { id: "veto", text },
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
    '"enum" === "enum"',
    "var o={true:7};o.true===7",
    "var o={\\u0074rue:7};o.\\u0074rue===7",
    "var o={enum(){return 7}};o.enum()===7",
    "var await=7;({await}).await===7",
    "var yield=7;({yield}).yield===7",
    "var a=7;({\\u0061}).a===7",
    "class C {true=7;}new C().true===7",
    "async function f(){return {await:7}};true",
    "function* f(){return {yield:7}};f().next().value.yield===7",
    "async function f(){function g(){var await=7;return {await}}return g()};true",
    "function* f(){function g(){var yield=7;return {yield}}return g()}f().next().value.yield===7",
    "async function f(){await 7;return await 8}true",
    "async function f(){await\n7}true",
    "function* f(){yield;}f().next().done===false",
    "function* f(){yield 7}f().next().value===7",
    "async function f(){function g(){await:;}g()}true",
    "function* f(){function g(){yield:;}g()}f().next().done",
    "async function f(){var g=()=>{await:;};g()}true",
];
for (const text of positives) {
    const prepared = prepareBoundedScript(
        { id: "valid-reference", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(prepared.kind === "ready", "valid preparation: " + text);
    if (prepared.kind !== "ready") {
        continue;
    }
    const result = evaluateScript(
        createScriptSession({ maxSteps: 10000, maxCalls: 64 }),
        prepared.record,
    ).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}

const observation = observeScripts({
    nonce: "identifier-reference",
    requestSha256: "a".repeat(64),
    action: "parse-only",
    preflightId: null,
    steps: 10000,
    calls: 64,
    units: [{ id: "u0", role: "test", text: "print('must not run'); ({false});" }],
});
check(
    observation.result.kind === "syntax-error" &&
        observation.operation.phase === "parse" &&
        observation.testBodyEvaluated === false,
    "parse-negative observation never evaluates body",
);
console.log("identifier reference certification passed");
