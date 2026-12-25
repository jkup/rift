import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { lex } from "../src/lexer.js";

function negative(text: string, strict: boolean): void {
    let effects = 0;
    const unit = {
        id: "identifier-token-error",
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
            prepared.rejection.ruleCode === "token-syntax",
        "certified: " + unit.text,
    );
    check(effects === 0, "no effects");
    const plan = parseBoundedScriptDeclarationPlan(unit);
    check(plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax", "public plan");
}
for (const name of [
    "\\u0000",
    "\\u200D",
    "\\u200C",
    "a\\u0020",
    "\\x61",
    "\\u{}",
    "\\u{110000}",
    "\\uD800",
    "\\u00xz",
    "\\u{00_76}",
    "\\u{_76}",
    "\\u{76_}",
    "\u2e2f",
    "\u180e",
]) {
    for (const context of [
        "E;",
        "var E=1;",
        "let E=1;",
        "function f(E){}",
        "function E(){}",
        "class E{}",
        "({E:1});",
        "o.E;",
        "class C{E;}",
        "class C{E(){}}",
        "class C{#E;m(){return this.#E}}",
        "#E in o;",
    ]) {
        const text = context.replaceAll("E", name);
        negative(text, false);
        negative(text, true);
    }
    check(lex(name, true).error !== null, "ordinary lexer rejects malformed names");
}
for (const gap of [" ", "\t", "\n", "\r\n", "\u2028", "\u2029", "\uFEFF"]) {
    for (const context of [
        "class C{#Ex;}",
        "class C{static #Ex=1;}",
        "class C{#Ex(){}}",
        "class C{get #Ex(){}}",
        "class C{set #Ex(v){}}",
        "class C{async #Ex(){}}",
        "class C{async *#Ex(){}}",
        "class C{#x;m(){return this.#Ex}}",
        "o.#Ex;",
        "#Ex in o;",
    ]) {
        const text = context.replace("E", gap);
        negative(text, false);
        negative(text, true);
    }
}
for (const text of ["#;", "#!1;", "#\\u0021", "class C{#;}", "class C{#=1;}"]) {
    negative(text, false);
    negative(text, true);
}
for (const invalid of ["var \\u0000;", "class C{# x;}", ";#!1;", "var \\u{00_76};"]) {
    for (const other of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "let x;let x;",
        "class D{m(){return this.#missing}}",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [invalid + other, other + invalid]) {
            const prepared = prepareBoundedScript(
                { id: "identifier-token-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
                "whole-source veto: " + text,
            );
        }
    }
}
for (const text of [
    "var \\u0061=1; a===1",
    "#!/usr/bin/env rift\ntrue",
    "var a\\u200C=2; a‌===2",
    "var \\u{10400}=3; 𐐀===3",
    "var é=1,é=2;é!==é",
    "var o={\\u0069f:2};o.if===2",
    "class C{#\\u0078=2;read(){return this.#x}}new C().read()===2",
    "class C{#𐐀=3;read(){return this.#\\u{10400}}}new C().read()===3",
    "class C{#if=4;read(){return this.#if}}new C().read()===4",
    "class C{#a‌=5;read(){return this.#a\\u200C}}new C().read()===5",
    "class C{#x;has(o){return #x in o}}new C().has(new C())",
]) {
    const prepared = prepareBoundedScript(
        { id: "identifier-token-valid", text },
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
console.log("Identifier token certification passed");
