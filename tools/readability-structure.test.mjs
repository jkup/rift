import test from "node:test";
import assert from "node:assert/strict";
import {
    measureStructure,
    structuralViolations,
    compareStructure,
} from "./readability-structure.mjs";

test("structure measures nesting independently of callbacks and flat else-if chains", () => {
    const metrics = measureStructure(
        "src/example.ts",
        `
function inspect() {
  if (a) { if (b) { if (c) { if (d) { if (e) { use(); } } } } }
  else if (other) { use(); }
  register(() => { if (ready) { use(); } });
}`,
    );
    assert.equal(metrics.find((entry) => entry.name === "inspect").depth, 5);
    assert.equal(metrics.find((entry) => entry.name.includes("callback")).depth, 1);
    assert.equal(structuralViolations(metrics)[0].rule, "depth");
});

test("size excludes blank and comment-only lines and exempts test matrices", () => {
    const source = "// header\n\nfunction check() {\n/* comment */\n  use();\n}\n";
    const metrics = measureStructure("src/example.ts", source);
    assert.equal(metrics[0].fileLines, 3);
    assert.equal(metrics[1].functionLines, 3);
    const testMetrics = measureStructure("test/example.ts", source);
    assert.equal(testMetrics[0].fileLines, 0);
    assert.equal(testMetrics[1].functionLines, 0);
});

test("wide syntax trees do not exhaust the host argument limit", () => {
    const source = `const values = [${"0,".repeat(150_000)}];`;
    assert.deepEqual(measureStructure("src/wide.ts", source), [
        { filename: "src/wide.ts", name: "<module>", depth: 0, fileLines: 1 },
    ]);
});

test("comment masking preserves code, UTF-16 offsets and mixed line endings", () => {
    const source = [
        "// header 😀\r\n",
        "function check() { /* inline 😀 */\r\n",
        "/* multiline\r\n",
        "   comment */\n",
        '  const text = "/* not a comment 😀 */"; // trailing\n',
        "  /* before */ use(text); /* after */\r\n",
        "}\n",
        "/* footer */",
    ].join("");
    assert.deepEqual(measureStructure("src/comments.ts", source), [
        { filename: "src/comments.ts", name: "<module>", depth: 0, fileLines: 4 },
        { filename: "src/comments.ts", name: "check", depth: 0, functionLines: 4 },
    ]);
});

test("baseline fails for growth, new violations, stale allowances and invalid records", () => {
    const entry = { filename: "src/example.ts", name: "inspect", rule: "depth", value: 5 };
    assert.deepEqual(compareStructure([entry], [entry]), []);
    assert.match(compareStructure([{ ...entry, value: 6 }], [entry])[0], /Increased/);
    assert.match(compareStructure([entry], [])[0], /New/);
    assert.match(compareStructure([], [entry])[0], /Remove resolved/);
    assert.match(compareStructure([entry], [{ ...entry, value: 6 }])[0], /Reduce baseline/);
    assert.match(compareStructure([], [{ ...entry, value: 3 }])[0], /Invalid/);
    assert.match(compareStructure([entry], [entry, entry])[0], /duplicate/);
});
