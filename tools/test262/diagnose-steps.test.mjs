import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { diagnose, diagnosticOptions, stepSelection, verifyPlan } from "./diagnose-steps.mjs";
import { sha256 } from "./input.mjs";
import { readReport } from "./report.mjs";
import { sourceUnit } from "./runner-input.mjs";
import { report } from "./test-support/native-report.mjs";

test("diagnostics require an explicit step budget and default to one worker", () => {
    const run = resolve("saved run");
    assert.deepEqual(diagnosticOptions(["saved run", "--steps", "1"]), {
        run,
        steps: 1,
        filter: "",
        jobs: 1,
    });
    const args = ["--jobs", "8", "--steps", "2147483647", "saved run", "--filter", "/array/"];
    assert.deepEqual(diagnosticOptions(args), {
        run,
        steps: 2147483647,
        jobs: 8,
        filter: "/array/",
    });
});

test("diagnostics reject incomplete arguments, extra paths and invalid limits", () => {
    for (const args of [
        ["run"],
        ["--steps", "1"],
        ["run", "--steps"],
        ["run", "--steps", "1", "other"],
        ["run", "--steps", "1", "--unknown"],
        ["run", "--steps", "1", "--filter"],
        ["run", "--steps", "0"],
        ["run", "--steps", "1.5"],
        ["run", "--steps", "2147483648"],
        ["run", "--steps", "1", "--jobs", "0"],
        ["run", "--steps", "1", "--jobs", "9"],
    ]) {
        assert.throws(() => diagnosticOptions(args), args.join(" "));
    }
});

const source = "throw new TypeError();";
const strict = {
    path: "test/slow.js",
    variant: "strict",
    sourceSha256: sha256(source),
    async: false,
    negative: { phase: "runtime", type: "TypeError" },
};
const sloppy = { ...strict, variant: "non-strict" };
const other = { ...strict, path: "test/another.js" };
const harness = { ...strict, path: "test/harness.js" };
const skipped = { ...strict, path: "test/skipped.js", status: "skip" };
const unknown = { path: "test/bad.js", variant: null, status: "input-error" };

function plan(row) {
    const text = row.variant === "strict" ? '"use strict";\n' + source : source;
    return {
        ...row,
        inputs: [
            { path: "harness/assert.js", sha256: sha256("assert") },
            { path: "harness/sta.js", sha256: sha256("sta") },
            { path: row.path, sha256: sha256(text) },
        ],
    };
}

function savedRun(t) {
    const directory = mkdtempSync(join(tmpdir(), "rift-steps-"));
    t.after(() => rmSync(directory, { recursive: true, force: true }));
    const path = join(directory, "report.json");
    const steps = {
        status: "resource-limit",
        reason: "steps",
        observation: { result: { guardCode: "steps" } },
    };
    const value = report([
        { ...other, ...steps },
        { ...strict, ...steps },
        {
            ...sloppy,
            status: "resource-limit",
            reason: "calls",
            observation: { result: { guardCode: "calls" } },
        },
        { ...harness, ...steps, status: "harness-error" },
        skipped,
        unknown,
    ]);
    const records = [plan(strict), plan(sloppy), plan(other), plan(harness), skipped, unknown];
    const selection = { version: 2, moduleInputsSha256: value.moduleInputsSha256, records };
    value.selectionSha256 = sha256(JSON.stringify(selection));
    writeFileSync(path, JSON.stringify(value));
    return { index: readReport(path), selection, run: directory, value };
}

test("replay rejects incompatible limits, selection, build or executable before launch", async (t) => {
    const { run, value, selection } = savedRun(t);
    const check = (steps = 200000) => diagnose({ run, steps, filter: "", jobs: 1 });
    const save = () => writeFileSync(join(run, "report.json"), JSON.stringify(value));
    await assert.rejects(check(value.limits.steps), /must exceed/);
    value.limits.wallMs = 2147483648;
    save();
    await assert.rejects(check(), /incompatible/);
    value.limits.wallMs = 10000;
    value.build = { sha256: sha256("driver"), command: "ignored" };
    save();
    const planPath = join(run, "selection.json");
    writeFileSync(planPath, JSON.stringify(selection) + " ");
    await assert.rejects(check(), /selection changed/);
    writeFileSync(planPath, JSON.stringify(selection));
    const driver = join(run, process.platform === "win32" ? "rift-test262.exe" : "rift-test262");
    writeFileSync(driver, "driver");
    const build = { status: 0, signal: null, error: null, stdout: "" };
    const coverage = { ...build, stdout: "in dynamic tier 1" };
    const proof = { verdict: "PASS", build, coverage };
    const writeProof = () => writeFileSync(join(run, "build.json"), JSON.stringify(proof));
    writeProof();
    await assert.rejects(check(), /static build evidence/);
    coverage.stdout =
        "statements analyzed 1\ncompile statically 1 (100%)\nfully static — all analyzed statements compile to native code.";
    writeProof();
    value.policy.intlLocale = true;
    save();
    await assert.rejects(check(), /locale profile/);
    value.config["intl-locale"] = true;
    value.build.icu4x = { version: "2.4.0", ffiSha256: sha256("locale binding") };
    save();
    await assert.rejects(check(), /static build evidence/);
    delete value.policy.intlLocale;
    delete value.config["intl-locale"];
    delete value.build.icu4x;
    save();
    writeFileSync(driver, "changed");
    await assert.rejects(check(), /static build evidence/);
    writeFileSync(driver, "driver");
    const modules = join(run, "sources/modules");
    mkdirSync(join(modules, "test"), { recursive: true });
    mkdirSync(join(modules, "harness"));
    const manifest = join(modules, "module-inputs.json");
    writeFileSync(manifest, "changed");
    await assert.rejects(check(), /module manifest changed/);
    const original = JSON.stringify({ version: 1, entries: [] });
    writeFileSync(manifest, original);
    selection.moduleInputsSha256 = sha256(original);
    value.moduleInputsSha256 = selection.moduleInputsSha256;
    value.selectionSha256 = sha256(JSON.stringify(selection));
    writeFileSync(planPath, JSON.stringify(selection));
    save();
    writeFileSync(join(modules, "test", "unexpected.js"), "export default 1");
    await assert.rejects(check(), /snapshot changed/);
});

test("only observed step limits qualify, in selection order and by exact variant", (t) => {
    const { index, selection } = savedRun(t);
    assert.deepEqual(stepSelection(index, selection, ""), [plan(strict), plan(other)]);
    assert.deepEqual(stepSelection(index, selection, "low."), [plan(strict)]);
    assert.throws(() => stepSelection(index, selection, "skipped"));
});

test("missing or conflicting resource guards cannot silently shrink a replay", (t) => {
    const { index, selection } = savedRun(t);
    const row = index.variants.get(JSON.stringify([other.path, other.variant]));
    for (const guard of [undefined, "", "calls"]) {
        row.guardCode = guard;
        assert.throws(() => stepSelection(index, selection, "slow."), /guard evidence/);
    }
});

test("filtering still validates the entire original selection and snapshot", (t) => {
    const { index, selection } = savedRun(t);
    const select = (change) => stepSelection(index, { ...selection, ...change }, "slow");
    assert.throws(() => select({ version: 1 }));
    assert.throws(() => select({ moduleInputsSha256: sha256("changed") }));
    assert.throws(() => select({ records: selection.records.slice(0, -1) }));
    for (const patch of [
        { path: strict.path },
        { variant: "module" },
        { sourceSha256: sha256("changed") },
        { async: true },
        { negative: { phase: "runtime", type: "RangeError" } },
        { negative: { phase: "parse", type: "TypeError" } },
    ]) {
        const records = selection.records.with(2, { ...plan(other), ...patch });
        assert.throws(() => select({ records }), JSON.stringify(patch));
    }
});

test("prepared inputs must preserve harness order and transformed strict source", () => {
    const record = plan(strict);
    const first = sourceUnit(Buffer.from("assert"), "harness/assert.js", "harness", 0);
    const second = sourceUnit(Buffer.from("sta"), "harness/sta.js", "harness", 1);
    const root = sourceUnit(Buffer.from(source), strict.path, "test", 2, "strict");
    const raw = sourceUnit(Buffer.from(source), strict.path, "test", 2);
    const prepared = { ...strict, inputs: [first, second, root] };
    verifyPlan(record, prepared);
    for (const changed of [
        undefined,
        { ...strict, status: "skip" },
        { ...prepared, negative: null },
        { ...prepared, inputs: [second, first, root] },
        { ...prepared, inputs: [first, root] },
        { ...prepared, inputs: [first, second, raw] },
    ]) {
        assert.throws(() => verifyPlan(record, changed));
    }
});
