import { check } from "./support/check.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { parseBoundedScriptDeclarationPlan } from "../src/parser.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { createLexer } from "../src/lexer.js";

function negative(source: string): void {
    for (const strict of [false, true]) {
        const text = (strict ? "'use strict';" : "") + "console.log('must not run');" + source;
        let effects = 0;
        const prepared = prepareBoundedScript(
            { id: "lexical-boundary", text },
            new Realm((_line: string) => {
                effects++;
            }, "script"),
        );
        check(
            prepared.kind === "blocked" &&
                prepared.rejection.kind === "syntax-error" &&
                prepared.rejection.ruleCode === "token-syntax",
            "certified: " + JSON.stringify(text),
        );
        check(effects === 0, "no effects");
        const plan = parseBoundedScriptDeclarationPlan({ id: "public-lexical", text });
        check(
            plan.kind === "blocked" && plan.rejection.kind === "unsupported-syntax",
            "public plan",
        );
    }
}
for (const text of [
    "function f(#!\n_){}",
    "function f(){#!\n_}",
    "#!\n_",
    "function f(){#!/* tail remains a comment */\n_}",
]) {
    negative(text);
}
for (const quote of ["'", '"']) {
    for (const newline of ["\n", "\r", "\r\n"]) {
        const literal = quote + "a" + newline + "b" + quote;
        for (const context of ["E;", "var x=E;", "({x:E});", "function f(){return E;}", "[E];"]) {
            negative(context.replace("E", literal));
        }
    }
    for (const suffix of ["", "abc", "abc\\", "abc\\" + quote]) {
        for (const prefix of ["", "var x=", "throw "]) {
            const text = prefix + quote + suffix;
            negative(text);
            const lexer = createLexer(text, true, false, true);
            let token = lexer.next();
            while (token.kind !== "eof") {
                token = lexer.next();
            }
            check(token.start === text.length && token.end === text.length, "exact EOF boundary");
        }
    }
}
for (const comment of ["/*", "/* *", "/* text\n", "/* // still a block", "/* 'not a string"]) {
    for (const prefix of ["", "var x=1;", "function f(){}", "var x=1\n"]) {
        negative(prefix + comment);
    }
}
for (const newline of ["\n", "\r", "\r\n", "\u2028", "\u2029"]) {
    const lexer = createLexer("/a" + newline + "b/g;next", true, false, true);
    const literal = lexer.rescanRegExp(lexer.next());
    check(literal.kind === "regexp", "audit RegExp token");
    lexer.next();
    const following = lexer.next();
    check(following.loc.line === 2 && following.loc.column === 5, "location after recovered line");
    for (const body of ["aEb", "[aEb]", "\\E", "[\\E]"]) {
        const literal = "/" + body.replace("E", newline) + "/g";
        for (const context of ["E;", "var x=E;", "function f(){return E;}", "[E];"]) {
            negative(context.replace("E", literal));
        }
    }
    for (const prefix of ["/a", "/[a", "/a\\", "/[a\\"]) {
        negative(prefix + newline + "var next=1;");
        const unclosed = createLexer(prefix + newline + "next;", true, false, true);
        const rejected = unclosed.rescanRegExp(unclosed.next());
        const following = unclosed.next();
        check(rejected.end === prefix.length, "unclosed RegExp stops at first line break");
        check(following.text === "next" && following.loc.line === 2, "retains following source");
    }
}
for (const literal of ["/", "/a", "/[a/", "/a\\", "/\\/", "/[\\]/"]) {
    for (const prefix of ["", "var x=", "throw ", "function f(){return "]) {
        negative(prefix + literal);
    }
}
for (const source of [
    "'''",
    '"""',
    "'a' 'unfinished",
    "0x 1;",
    "const x;0x;",
    "0x;const x;",
    "({a:0x b:2});",
    "({#x(){}});'\\x';",
    "'\\x';({#x(){}});",
    "for(let x=1 in{}){}'\\x';",
    "var [x];'\\x';",
]) {
    negative(source);
}
for (const grammar of ["const x;", "({a:1 b:2});", "({#x(){}});", "for(let x=1 in{}){}"]) {
    for (const other of [
        "import.source(class { accessor x = 'resource' });",
        "async function f(){await import.source(class { accessor x = 'resource' });}",
        "import.source(class { accessor x = 'x' });",
        "import.source(class { accessor x = 'veto' });",
        "import.source(class { accessor x = 'uncovered-expression' });",
        "let q;let q;",
    ]) {
        for (const text of [grammar + "'\\x';" + other, other + grammar + "'\\x';"]) {
            const prepared = prepareBoundedScript(
                { id: "mixed-lexical-veto", text },
                new Realm((_line: string) => {}, "script"),
            );
            check(
                prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
                "mixed grammar veto: " + text,
            );
        }
    }
}
negative("function f(){/*");
negative("/a\n/v;");
for (const other of [
    "import.source(class { accessor x = 'x' });",
    "import.source(class { accessor x = 'veto' });",
    "import.source(class { accessor x = 'uncovered-expression' });",
    "let q;let q;",
]) {
    for (const text of [
        other + "var x='a\nb';",
        "var x='a\nb';" + other,
        other + "'unfinished",
        other + "/* unfinished",
    ]) {
        const prepared = prepareBoundedScript(
            { id: "lexical-veto", text },
            new Realm((_line: string) => {}, "script"),
        );
        check(
            prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
            "whole-source veto: " + text,
        );
    }
}
for (const text of [
    "function f(){#!import.source(class { accessor x = 'hashbang-tail-veto' });}",
    "function f(#!x=import.source(class { accessor x = 'hashbang-parameter-veto' })){}",
    "function f(){import.source(class { accessor x = 'veto' });/*",
    "var x=`unfinished",
    "/a\nimport.source(class { accessor x = 'unclosed-literal-veto' });",
    "/[a/\nimport.source(class { accessor x = 'unclosed-class-veto' });",
    "/a\\\nimport.source(class { accessor x = 'unclosed-escape-veto' });",
    "/a\n/v;import.source(class { accessor x = 'unicode-set-veto' });",
    "/a\n/;import.source(class { accessor x = 'x' });",
    "import.source(class { accessor x = 'veto' }); /a\n/;",
    "/a\n/;let x;let x;",
    "/a\n/;import.source(class { accessor x = 'uncovered-operand' });",
    "import.source(class { accessor x = 'unclosed-prefix-veto' });/a",
    "/a\nlet x;let x;",
    "`x${import.source(class { accessor x = 'x' })}",
    "/*" + "x".repeat(100001),
]) {
    const prepared = prepareBoundedScript(
        { id: "lexical-incomplete", text },
        new Realm((_line: string) => {}, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind !== "syntax-error",
        "incomplete grammar: " + text.slice(0, 50),
    );
}
for (const text of [
    "'a\\\nb'==='ab'",
    "'a\\\rb'==='ab'",
    "'a\\\r\nb'==='ab'",
    "'a\u2028b'.length===3",
    "'a\u2029b'.length===3",
    "'a\\\'b'===\"a'b\"",
    '"a\\"b"===\'a"b\'',
    "function f(){return/*\n*/7}f()===undefined",
    "var x=/*comment*/1;x===1",
    "var x=1;//tail\nx===1",
    "`a\nb`==='a\\nb'",
    'function f(){try{eval("\'unterminated")}catch(e){return e instanceof SyntaxError}}f()',
]) {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "lexical-valid", text }, realm);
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
console.log("Lexical boundary certification passed");
