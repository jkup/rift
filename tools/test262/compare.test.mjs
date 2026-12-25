import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { compareReports } from "./compare.mjs";
import { sha256 } from "./input.mjs";
import { defaultLimits } from "./runner-execute.mjs";
import { report } from "./test-support/native-report.mjs";

const scratch = resolve("build/test262-compare-tests");
mkdirSync(scratch, { recursive: true });
const directory = mkdtempSync(join(scratch, "run-"));

const ordinary = {
    path: "test/example.js",
    async: false,
    negative: null,
    sourceSha256: sha256("/*---\ndescription: example\n---*/\n1;"),
};
const sloppy = { ...ordinary, variant: "non-strict", status: "fail" };
const strict = { ...ordinary, variant: "strict", status: "pass" };
const moduleTest = {
    path: "test/weak.js",
    variant: "module",
    async: false,
    negative: { phase: "runtime", type: "TypeError" },
    sourceSha256: sha256(`/*---
description: WeakRef requires an object or symbol
flags: [module]
features: [WeakRef]
negative:
  phase: runtime
  type: TypeError
---*/
new WeakRef(0);`),
    status: "pass",
};
const unknown = { path: "test/bad.js", variant: null, status: "input-error", reason: "metadata" };
const skipped = { ...moduleTest, status: "skip", reason: "feature:WeakRef: unsupported" };
const policy = { features: { WeakRef: "unsupported" } };

function files(before, after) {
    const paths = [join(directory, "before.json"), join(directory, "after.json")];
    writeFileSync(paths[0], JSON.stringify(before));
    writeFileSync(paths[1], JSON.stringify(after));
    return paths;
}

function run(before, after) {
    return spawnSync(process.execPath, ["tools/test262/compare.mjs", ...files(before, after)], {
        encoding: "utf8",
    });
}

test("a net pass gain still reports the exact regressed mode and preserves unknown files", () => {
    const before = report([sloppy, strict, skipped, unknown], "", policy);
    const after = report([
        unknown,
        moduleTest,
        { ...strict, status: "timeout" },
        { ...sloppy, status: "pass" },
    ]);
    const result = run(before, after);
    assert.equal(result.status, 1, result.stderr);
    assert.deepEqual(JSON.parse(result.stdout), {
        filter: "",
        discoveredFiles: 3,
        selectedFiles: 3,
        knownVariants: 3,
        unknownVariantFiles: 1,
        selectionChanged: true,
        policyChange: { before: policy, after: { features: {} } },
        before: { fail: 1, pass: 1, skip: 1, "input-error": 1 },
        after: { pass: 2, timeout: 1, "input-error": 1 },
        passDelta: 1,
        transitions: {
            "fail -> pass": 1,
            "pass -> timeout": 1,
            "skip -> pass": 1,
            "input-error -> input-error": 1,
        },
        regressions: [{ path: "test/example.js", variant: "strict", from: "pass", to: "timeout" }],
        newPasses: [
            { path: "test/example.js", variant: "non-strict", from: "fail", to: "pass" },
            { path: "test/weak.js", variant: "module", from: "skip", to: "pass" },
        ],
        newSkips: [],
    });
});

test("filtered reports distinguish new skips from fixes, including previously failing variants", () => {
    const after = report([skipped], "weak", policy);
    for (const from of ["pass", "fail"]) {
        const before = report([{ ...moduleTest, status: from }], "weak");
        const result = run(before, after);
        assert.equal(result.status, 1, result.stderr);
        const diff = JSON.parse(result.stdout);
        assert.equal(diff.filter, "weak");
        assert.equal(diff.knownVariants, 1);
        assert.deepEqual(diff.newPasses, []);
        const change = { path: "test/weak.js", variant: "module", from, to: "skip" };
        assert.deepEqual(diff.newSkips, [change]);
        assert.deepEqual(diff.regressions, from === "pass" ? [change] : []);
    }
    const result = run(after, after);
    assert.equal(result.status, 0, result.stderr);
    const diff = JSON.parse(result.stdout);
    assert.equal(diff.policyChange, null);
    assert.equal(diff.selectionChanged, false);
    assert.deepEqual(diff.transitions, { "skip -> skip": 1 });
});

test("status changes count every mode even when neither report has any passes", () => {
    const before = report([sloppy, { ...strict, status: "fail" }, skipped], "", policy);
    const after = report([
        { ...sloppy, status: "resource-limit" },
        { ...strict, status: "resource-limit" },
        { ...moduleTest, status: "unsupported" },
    ]);
    const diff = compareReports(...files(before, after));
    assert.deepEqual(diff.transitions, { "fail -> resource-limit": 2, "skip -> unsupported": 1 });
    assert.equal(diff.passDelta, 0);
    assert.deepEqual(diff.newPasses, []);
    assert.deepEqual(diff.regressions, []);
});

test("incompatible scopes, snapshots and limits fail before reporting any gains", () => {
    const before = report([sloppy, strict]);
    for (const [after, error] of [
        [report([strict]), /scope/],
        [report([sloppy, strict], "example"), /scope/],
        [{ ...before, moduleInputsSha256: sha256("other corpus") }, /moduleInputsSha256/],
        [{ ...before, moduleInputFiles: 6 }, /moduleInputFiles/],
        [{ ...before, limits: { ...defaultLimits, steps: 300000 } }, /limits/],
    ]) {
        assert.throws(() => compareReports(...files(before, after)), error);
    }
    const invalid = run(before, { ...before, counts: { pass: 2 } });
    assert.equal(invalid.status, 2);
    assert.equal(invalid.stdout, "");
    assert.match(invalid.stderr, /after.json.*counts/);
});

test("locale comparisons require matched profiles, data versions and bindings", () => {
    const standard = report([strict]);
    const enabled = {
        ...standard,
        config: { ...standard.config, "intl-locale": true },
        policy: { features: {}, intlLocale: true },
        build: { icu4x: { version: "2.4.0", ffiSha256: sha256("binding") } },
    };
    const compare = (after) => compareReports(...files(enabled, after));
    assert.equal(compare(enabled).passDelta, 0);
    assert.throws(() => compare(standard), /different icu4x/);
    for (const change of [{ version: "next" }, { ffiSha256: sha256("different") }]) {
        const icu4x = { ...enabled.build.icu4x, ...change };
        assert.throws(() => compare({ ...enabled, build: { icu4x } }), /different icu4x/);
    }
    for (const change of [
        { config: standard.config },
        { policy: standard.policy },
        { build: {} },
        { build: { icu4x: { version: "2.4.0", ffiSha256: "unknown" } } },
        { build: { icu4x: { version: "", ffiSha256: sha256("binding") } } },
    ]) {
        assert.throws(() => compare({ ...enabled, ...change }), /locale profile/);
    }
    const current = { ...standard, config: { ...standard.config, "intl-locale": false } };
    assert.equal(compareReports(...files(standard, current)).passDelta, 0);
});

test("equal totals do not hide changed identities or duplicated modes", () => {
    const before = report([sloppy, strict]);
    for (const [patch, error] of [
        [{ variant: "raw" }, /Missing variant.*strict/],
        [{ variant: "non-strict" }, /Duplicate variant/],
        [{ sourceSha256: sha256("different") }, /Changed sourceSha256/],
        [{ async: true }, /Changed async/],
        [{ negative: { phase: "parse", type: "SyntaxError" } }, /Changed negative/],
        [{ variant: null }, /Invalid variant/],
        [{ status: "passed" }, /Invalid test path or status/],
    ]) {
        const after = report([sloppy, { ...strict, ...patch }]);
        assert.throws(() => compareReports(...files(before, after)), error);
    }
});

test("unknown metadata cannot shrink the denominator or coexist with known modes", () => {
    const before = report([sloppy, strict, unknown]);
    const after = report([sloppy, strict, { ...moduleTest, path: unknown.path }]);
    assert.throws(() => compareReports(...files(before, after)), /scope/);
    const mixed = report([strict, { ...unknown, path: strict.path }]);
    assert.throws(() => compareReports(...files(before, mixed)), /known and unknown/);
    const stale = { ...before, unknownVariantFiles: 0 };
    assert.throws(() => compareReports(...files(before, stale)), /unknownVariantFiles/);
});
