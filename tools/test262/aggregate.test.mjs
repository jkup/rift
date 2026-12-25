import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { aggregateReport, verifySummary } from "./aggregate.mjs";
import { sha256 } from "./input.mjs";
import { report } from "./test-support/native-report.mjs";

function writeReport(t, value) {
    const dir = mkdtempSync(join(tmpdir(), "rift report "));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, "report.json");
    writeFileSync(path, JSON.stringify(value));
    return path;
}

const pass = {
    path: "test/language/expressions/addition/coercion.js",
    variant: "strict",
    async: false,
    negative: null,
    sourceSha256: sha256("example"),
    status: "pass",
};

test("aggregation retains every mode, skip reason and unknown file in the right area", (t) => {
    const value = report([
        pass,
        { ...pass, variant: "non-strict", status: "timeout" },
        { ...pass, path: "test/language/statements/for/a.js", status: "resource-limit" },
        { ...pass, path: "test/built-ins/WeakRef/a.js", status: "skip", reason: "feature:WeakRef" },
        { path: "test/intl402/bad.js", variant: null, status: "input-error" },
    ]);
    const actual = aggregateReport(writeReport(t, value));
    assert.equal(actual.reportSha256, sha256(JSON.stringify(value)));
    assert.equal(actual.knownVariants, 4);
    assert.equal(actual.unknownVariantFiles, 1);
    assert.deepEqual(actual.skips, { "feature:WeakRef": 1 });
    assert.deepEqual(actual.groups, [
        { area: "built-ins/WeakRef", total: 1, counts: { skip: 1 } },
        { area: "intl402", total: 1, counts: { "input-error": 1 } },
        { area: "language/expressions/addition", total: 2, counts: { pass: 1, timeout: 1 } },
        { area: "language/statements/for", total: 1, counts: { "resource-limit": 1 } },
    ]);
    assert.deepEqual(actual.sections.at(-1), {
        area: "language",
        total: 3,
        counts: { pass: 1, timeout: 1, "resource-limit": 1 },
    });
});

test("aggregation refuses inconsistent inputs and unexplained skips", (t) => {
    const value = report([pass]);
    value.counts.pass++;
    assert.throws(() => aggregateReport(writeReport(t, value)), /counts disagrees/);
    const missing = report([{ ...pass, status: "skip" }]);
    assert.throws(() => aggregateReport(writeReport(t, missing)), /Missing skip reason/);
});

test("summary verification binds counts to the exact report and filter", (t) => {
    const value = report([pass], "addition");
    const path = writeReport(t, value);
    const run = (...args) =>
        spawnSync(process.execPath, ["tools/test262/aggregate.mjs", path, ...args], {
            encoding: "utf8",
        });
    const result = run();
    assert.equal(result.status, 0, result.stderr);
    const summary = JSON.parse(result.stdout);
    assert.equal(summary.filter, "addition");
    assert.equal(run("--check", writeReport(t, summary)).status, 0);
    const changed = { ...summary, reportSha256: sha256("other report") };
    const bad = run("--check", writeReport(t, changed));
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /reportSha256/);
    delete summary.filter;
    assert.throws(() => verifySummary(aggregateReport(path), summary), /filter/);
    assert.equal(run("--check").status, 2);
});
