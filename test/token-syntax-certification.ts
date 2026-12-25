import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { createLexer, lex } from "../src/lexer.js";

function negative(text: string, strict: boolean): void {
    let effects = 0;
    const unit = {
        id: "token-error",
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
const invalid = [
    "0x",
    "0xg",
    "0b2",
    "0o8",
    "1e",
    "1e+",
    "1e-",
    "1e2n",
    "1.0n",
    ".1n",
    "08n",
    "01n",
    "1abc",
    "0b1z",
    "0x1n2",
    "1n2",
    "1nfoo",
    "1\\u005F2",
    "0\\u00620",
    "1\\u002F2",
    "'\\x'",
    "'\\x0'",
    "'\\xz0'",
    "'\\u000g'",
    "'\\u'",
    "'\\u{}'",
    "'\\u{110000}'",
    "`\\x`",
    "`\\u`",
    "`\\u{110000}`",
    "`\\1`",
    "`\\8`",
    "`\\9`",
    "`\\08`",
    "`a${1}\\u`",
    "`\\x${1}b`",
    "`a${1}\\x${2}b`",
];
for (const expression of invalid) {
    for (const context of [
        "E;",
        "var x=E;",
        "function f(){return E}",
        "({m(){return E}});",
        "class C{x=E}",
    ]) {
        const text = context.replace("E", expression);
        negative(text, false);
        negative(text, true);
    }
}
for (const text of [
    "@dec",
    "@ns.decorator;",
    "function f(){@dec}",
    "function* g(){@dec /* comment */}",
    "async function f(){@dec\n}",
    "async function* g(){@dec // comment\n}",
]) {
    negative(text, false);
    negative(text, true);
}
for (const text of [
    "@",
    "@;",
    "@dec class C{}",
    "@dec\nclass C{}",
    "@ns.dec /* comment */ class C{}",
    "@ns.dec // comment\n class C{}",
    "@ns.dec() class C{}",
    "@ns.dec /* unclosed",
    "@ns.dec; " + "(".repeat(300) + "0" + ")".repeat(300),
    "class C { @dec method(){} }",
    "@dec; @other class C{}",
    "@dec; let q; let q;",
    "@dec; class C { accessor x; }",
]) {
    const prepared = prepareBoundedScript(
        { id: "decorator-veto", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
        "decorator veto: " + text,
    );
}
negative("3in [];", false);
negative("3instanceof Object;", true);
for (const expression of ["'\\x'", "1abc", "`\\u`"]) {
    for (const suffix of [
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "let q;let q;",
        "(".repeat(300) + "0" + ")".repeat(300),
    ]) {
        for (const text of [expression + ";" + suffix, suffix + expression + ";"]) {
            const prepared = prepareBoundedScript(
                { id: "token-veto", text },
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
    "0x10===16&&0b10===2&&0o10===8&&1e+2===100&&.25===0.25",
    "1_000===1000&&0x1_0n===16n&&1_000n===1000n",
    "'\\x41\\u0042\\u{1f600}'==='AB😀'",
    "'\\uD800'.charCodeAt(0)===55296&&'\\u{DFFF}'.charCodeAt(0)===57343",
    "'\\00\\07\\377\\400\\8\\9'==='\\x00\\x07ÿ 089'",
    "`a${1}b${2}c`==='a1b2c'",
    "function tag(s){return s[0]===undefined&&s.raw[0]==='\\\\x'}tag`\\x`",
    "function tag(s,v){return s[0]==='a'&&s[1]===undefined&&v===1}tag`a${1}\\u`",
    "function tag(s,v){return s[0]===undefined&&s[1]==='b'&&v===1}tag`\\u{110000}${1}b`",
    "function tag(s){return s[0]===undefined}tag`\\8`",
]) {
    const prepared = prepareBoundedScript(
        { id: "token-valid", text },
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
const lexer = createLexer("'\\x'; 1foo; 0;", true, false, true);
while (lexer.next().kind !== "eof") {}
const audit = lexer.result();
check(audit.error === null && audit.errorCandidates.length === 2, "audit candidates");
check(
    audit.tokens[2].kind === "invalid-number" && audit.tokens[4].kind === "number",
    "invalid number state resets",
);
check(
    lex("'\\x';", true).error !== null && lex("1foo;", true).error !== null,
    "ordinary lexer still rejects",
);
console.log("Token syntax certification passed");
