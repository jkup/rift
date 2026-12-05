import { scanRegExpLiteral } from "../src/regexp/regexp-literal.js";

function check(value: boolean, message: string): void {
    if (!value) {
        throw new Error(message);
    }
}
function ready(source: string, pattern: string, flags: string, end: number, start = 0): void {
    const result = scanRegExpLiteral(source, start);
    check(result.kind === "ready", "literal scans: " + source);
    if (result.kind !== "ready") {
        throw new Error("ready scan invariant");
    }
    check(result.pattern === pattern && result.flags === flags, "raw body and flags: " + source);
    check(result.start === start && result.end === end, "UTF-16 range: " + source);
}
ready("/a/g.test('a')", "a", "g", 4);
ready("/=a/y", "=a", "y", 5);
ready("/(?:)/", "(?:)", "", 6);
ready("/[/]/", "[/]", "", 5);
ready("/[/*]/g", "[/*]", "g", 7);
ready("/[[]/", "[[]", "", 5);
ready("/[]]/", "[]]", "", 5);
ready("/[\\]/]/", "[\\]/]", "", 7);
ready("/a\\/b/gi", "a\\/b", "gi", 8);
ready("/\\\\/g", "\\\\", "g", 5);
ready("/\\u0061\\n/", "\\u0061\\n", "", 10);
ready("/'\"`${}()}/", "'\"`${}()}", "", 11);
ready("/a/gg0$_z", "a", "gg0$_z", 9);
ready("/a/\\u0067", "a", "", 3);
ready("/a/\u2028x", "a", "", 3);
ready("/a/\u2029x", "a", "", 3);
ready("/😀/", "😀", "", 4);
ready("/\ud800/", "\ud800", "", 3);
ready("/\0/", "\0", "", 3);
ready("x = /a/g;", "a", "g", 8, 4);
ready("/a/ / 2", "a", "", 3);
ready("/a//*comment*/", "a", "", 3);
for (const source of ["/", "/a", "/a\\", "/[", "/[/", "/[a/", "/[\\]/", "//", "/**/"]) {
    check(
        scanRegExpLiteral(source, 0).kind === "syntax-error",
        "invalid delimiter form: " + source,
    );
}
for (const line of ["\n", "\r", "\u2028", "\u2029"]) {
    for (const prefix of ["/a", "/[a", "/a\\", "/[a\\"]) {
        const result = scanRegExpLiteral(prefix + line + "/", 0);
        check(
            result.kind === "syntax-error" && result.offset === prefix.length,
            "line terminator rejected inside body/escape/class",
        );
        const closed = prefix + line + (prefix.startsWith("/[") ? "]" : "") + "/g;";
        const recovered = scanRegExpLiteral(closed, 0, true);
        check(
            recovered.kind === "ready" &&
                recovered.invalidOffset === prefix.length &&
                recovered.flags === "g" &&
                recovered.end === closed.length - 1,
            "rejection audit retains closing delimiter and flags",
        );
        const unclosed = scanRegExpLiteral(prefix + line + "next;", 0, true);
        check(
            unclosed.kind === "ready" &&
                unclosed.invalidOffset === prefix.length &&
                unclosed.end === prefix.length &&
                unclosed.pattern === "" &&
                unclosed.flags === "",
            "unclosed audit token preserves following line",
        );
    }
}
for (const source of ["/", "/a", "/[a/", "/a\\"]) {
    const result = scanRegExpLiteral(source, 0, true);
    check(
        result.kind === "ready" &&
            result.end === source.length &&
            result.invalidOffset === source.length,
        "unclosed audit token retains EOF error offset",
    );
}
for (const suffix of ["é", "\u0300", "\u200c", "\u200d", "\u{10400}", "\u{1d7ce}"]) {
    ready("/a/g" + suffix + ";", "a", "g" + suffix, 4 + suffix.length);
}
for (const suffix of ["😀", "\u00a0", "\ufeff", "\u2000", "\u3000", "\ud800", "\udc00"]) {
    ready("/a/g" + suffix, "a", "g", 4);
}
const maximum = "/" + "a".repeat(99998) + "/";
ready(maximum, "a".repeat(99998), "", 100000);
const limited = scanRegExpLiteral(maximum + "g", 0);
check(
    limited.kind === "resource-limit" && limited.count === 100001 && limited.limit === 100000,
    "source-size budget",
);
console.log("RegExp literal scan passed");
