import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { parseRegExpSyntax } from "../src/regexp/regexp-pattern-syntax.js";
import { compileRegExpPattern, matchRegExp } from "../src/regexp/regexp-matcher.js";
import {
    normal,
    resourceFailure,
    type OperationContext,
    type ValueCompletion,
} from "../src/runtime.js";

function check(value: boolean, label: string): void {
    if (!value) {
        throw new Error(label);
    }
}
function passes(text: string): void {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "unicode-sets", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare " + text);
    }
    const result = evaluateScript(
        createScriptSession({ maxSteps: 100000, maxCalls: 64 }),
        prepared.record,
    ).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
for (const text of [
    "/[a&&a]/v.test('a') && !/[a&&b]/v.test('a')",
    "/[[a-z]--[aeiou]]/v.test('b') && !/[[a-z]--[aeiou]]/v.test('a')",
    "/[a--b--c]/v.test('a') && !/[a--a]/v.test('a')",
    "/[[a-z]&&[^b]&&[abc]]/v.test('a') && !/[[a-z]&&[^b]&&[abc]]/v.test('b')",
    "/[a&b]/v.test('&') && /[a!b]/v.test('!')",
    "/[\\q{ab|a}]/v.exec('ab')[0]==='ab'",
    "/^[\\q{ab|a}]b$/v.test('ab')",
    "/^[\\q{ab|}]$/v.test('') && /^[\\q{ab|}]$/v.test('ab') && !/^[\\q{ab|}]$/v.test('a')",
    "/[\\q{a|ab}]+?/v.exec('ab')[0]==='ab'",
    "var m=/^(?<x>[\\q{ab|a}])b$/dv.exec('ab');m.groups.x==='a'&&m.indices.groups.x.join(',')==='0,1'",
    "var m=/(?<=([\\q{ab|b}]))c/dv.exec('abc');m[1]==='ab'&&m.index===2&&m.indices[1].join(',')==='0,2'",
    "/^([\\q{aa|a}])+$/v.exec('aaa')[1]==='a'",
    "/^[\\q{ab|a}&&\\q{ab|b}]$/v.test('ab') && !/^[\\q{ab|a}&&\\q{ab|b}]$/v.test('a')",
    "/^[\\q{ab|a}--\\q{ab}]$/v.test('a') && !/^[\\q{ab|a}--\\q{ab}]$/v.test('ab')",
    "/[^\\q{ab}&&a]/v.test('a') && /[^a--\\q{ab}]/v.test('b')",
    "/[^\\q{😀|a}]/v.test('b') && !/[^\\q{😀|a}]/v.test('😀')",
    "/[[A]&&[a]]/iv.test('a') && !/[[A]--[a]]/iv.test('a')",
    "!/\\P{Lowercase_Letter}/iv.test('a') && !/\\P{Lowercase_Letter}/iv.test('A') && /\\P{Lowercase_Letter}/iv.test('1')",
    "/\\P{Lowercase_Letter}/iu.test('a') && !/[^\\p{Lowercase_Letter}]/iu.test('a')",
    "/^[[\\q{AB|a}]--[\\q{a}]]$/iv.test('ab')",
    "/(?i:[\\q{AB|a}])/v.exec('ab')[0]==='ab'",
    "/[a&&\\q{ab|a}]/iv.test('A') && /[\\q{a}]/iv.test('A')",
    "/[\\p{ASCII}]/iv.test('ſ') && /[\\p{ASCII}]/iv.test('K')",
    "!/[\\P{ASCII}]/iv.test('ſ') && !/[\\P{ASCII}]/iv.test('K')",
    "/[\\w&&\\q{ſ}]/iv.test('s') && !/[\\W]/iv.test('ſ')",
    "/(?<=([\\q{😀a|a}]))b/v.exec('😀ab')[1]==='😀a'",
    "/[[a]](b)\\1/v.test('abb')",
    "/\\p{RGI_Emoji}/v.exec('👩‍👩‍👧‍👦')[0]==='👩‍👩‍👧‍👦'",
    "/\\p{RGI_Emoji_Modifier_Sequence}/v.exec('👍🏽')[0]==='👍🏽'",
    "/\\p{RGI_Emoji_Flag_Sequence}/v.exec('🇬🇧')[0]==='🇬🇧'",
    "/\\p{Basic_Emoji}/v.exec('©️')[0]==='©️' && /\\p{Basic_Emoji}/v.test('⌚') && !/\\p{Basic_Emoji}/v.test('©')",
    "/\\p{Emoji_Keycap_Sequence}/v.exec('#️⃣')[0]==='#️⃣'",
    "/[\\p{RGI_Emoji_Flag_Sequence}--\\q{🇬🇧}]/v.test('🇫🇷') && !/[\\p{RGI_Emoji_Flag_Sequence}--\\q{🇬🇧}]/v.test('🇬🇧')",
    "var r=/[😀]/v;r.unicodeSets&&!r.unicode&&r.flags==='v'&&r.toString()==='/[😀]/v'",
    "Array.from('😀'.matchAll(/[\\q{}]/gv)).map(m=>m.index).join(',')==='0,2'",
    "'abab'.replace(/[\\q{ab|a}]/gv,'x')==='xx' && 'xaby'.split(/[\\q{ab|a}]/v).join(',')==='x,y'",
    "var r=/[\\q{ab|a}]/vy;r.lastIndex=1;var m=r.exec('xab');m.index===1&&r.lastIndex===3",
    "/[[a]\\q{\\u{1f600}}]/v.test('😀')",
]) {
    passes(text);
}
for (const pattern of [
    "[a&&b--c]",
    "[ab&&c]",
    "[a-b&&c]",
    "[a&&b-c]",
    "[a-]",
    "[--a]",
    "[a&&]",
    "[a&&&]",
    "[a&&&b]",
    "[()]",
    "[a/b]",
    "[!!]",
    "[##]",
    "[$$]",
    "[**]",
    "[++]",
    "[,,]",
    "[..]",
    "[::]",
    "[^\\q{ab}]",
    "[^\\q{}]",
    "[^\\q{ab}--a]",
    "\\P{RGI_Emoji}",
    "\\q{a}",
    "[\\q{a-b}]",
    "[\\q{\\d}]",
    "[\\q{a}-z]",
    "[\\q{a]",
    "[[a]",
    "[\\p{basic_emoji}]",
]) {
    check(
        parseRegExpSyntax(pattern, () => true, true, true).kind === "syntax-error",
        "set syntax: " + pattern,
    );
    passes(
        "var caught=false;try{new RegExp(" +
            JSON.stringify(pattern) +
            ",'v')}catch(e){caught=e instanceof SyntaxError}caught",
    );
    let effects = 0;
    const prepared = prepareBoundedScript(
        {
            id: "invalid-set",
            text: "console.log('must not run');/" + pattern + "/v",
        },
        new Realm((_line: string) => {
            effects++;
        }, "script"),
    );
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error" && effects === 0,
        "inert literal: " + pattern,
    );
}
check(
    parseRegExpSyntax("[".repeat(129) + "a" + "]".repeat(129), () => true, true, true).kind ===
        "depth-limit",
    "set nesting is bounded",
);
let steps = 0;
const realm = new Realm((_line: string) => {}, "script");
const context: OperationContext = {
    realm,
    call: (_callee, _receiver, _args, _loc): ValueCompletion => {
        throw new Error("no guest calls");
    },
    tick: (loc): ValueCompletion =>
        ++steps > 100000 ? resourceFailure("steps", steps, 100000, "set budget", loc) : normal(),
};
const parsed = parseRegExpSyntax("[\\q{aa|a}]*b", () => true, true, true);
if (parsed.kind !== "ready") {
    throw new Error("budget pattern");
}
const compiled = compileRegExpPattern(
    parsed.pattern,
    { ignoreCase: false, multiline: false, dotAll: false },
    context,
    { line: 1, column: 1 },
    true,
);
if (compiled.kind !== "ready") {
    throw new Error("budget compilation");
}
const property = parseRegExpSyntax("\\p{RGI_Emoji}", () => true, true, true);
if (property.kind !== "ready") {
    throw new Error("property budget pattern");
}
steps = 99980;
const exhausted = compileRegExpPattern(
    property.pattern,
    { ignoreCase: false, multiline: false, dotAll: false },
    context,
    { line: 1, column: 1 },
    true,
);
check(
    exhausted.kind === "abrupt" && exhausted.completion.origin.kind === "resource-limit",
    "string-property compilation charges work",
);
steps = 99980;
const result = matchRegExp(compiled.program, "aaaaaaaaaa", 0, false, context, {
    line: 1,
    column: 1,
});
check(
    result.kind === "abrupt" && result.completion.origin.kind === "resource-limit",
    "set backtracking charges work",
);
console.log("regexp unicode sets passed");
