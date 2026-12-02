import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { discoverTests, inputStore, skipReason } from "./runner-input.mjs";
import {
    defaultLimits,
    runProcess,
    executeTest,
    checkHarness,
    classifyResult,
    createBinding,
} from "./runner-execute.mjs";
import { parseScriptDriverResult } from "./script-driver-result.mjs";
import { options, summarize } from "./run.mjs";
import { mapConcurrent } from "../native-build-runner.mjs";

const scratchRoot = resolve("build/test262-runner-tests");
await mkdir(scratchRoot, { recursive: true });
const directory = await mkdtemp(join(scratchRoot, "run-"));
const corpus = join(directory, "corpus");
await mkdir(join(corpus, "test"), { recursive: true });
await mkdir(join(corpus, "harness"));
const sources = join(directory, "sources");
await mkdir(sources);
// doneprintHandle.js is copied verbatim from Test262 2e58f87d8350ad51224617a041c6e041d52f8444.
// The fixture directory retains Test262's BSD license.
for (const name of ["assert.js", "sta.js", "doneprintHandle.js"]) {
    await writeFile(
        join(corpus, "harness", name),
        await readFile(`test/fixtures/harness-bundle/${name}`),
    );
}
const store = inputStore(corpus, sources);
const policy = { features: { WeakRef: "not implemented" } };
const execution = {
    command: process.env.RIFT_TEST262_TEST_DRIVER ?? process.execPath,
    prefix: process.env.RIFT_TEST262_TEST_DRIVER
        ? []
        : [resolve("build/node/src/host/script-observation-driver.js")],
    directory,
    limits: defaultLimits,
};
async function prepare(name, frontmatter, source) {
    const path = `test/${name}.js`;
    await writeFile(
        join(corpus, path),
        `/*---\ndescription: runner regression\n${frontmatter}\n---*/\n${source}`,
    );
    return store.prepare(path, policy);
}

test("metadata expands both modes; fixtures are not standalone tests", async () => {
    const rows = await prepare("variants", "", "assert.sameValue(1, 1);");
    assert.deepEqual(
        rows.map((row) => row.variant),
        ["non-strict", "strict"],
    );
    assert.equal(rows[0].inputs.length, 3);
    assert.ok(rows[1].inputs.at(-1).text.startsWith('"use strict";\n'));
    assert.equal(rows[0].inputs[0], rows[1].inputs[0]);
    await writeFile(join(corpus, "test/ignored_FIXTURE.js"), "");
    assert.ok(!(await discoverTests(corpus)).some((path) => path.includes("_FIXTURE")));
});

test("raw tests receive no harness; unsupported profiles retain variants", async () => {
    const raw = await prepare("raw", "flags: [raw]", "1;");
    assert.equal(raw[0].inputs.length, 1);
    assert.equal(raw[0].variant, "raw");
    const skipped = await prepare("skip", "features: [WeakRef]", "new WeakRef({});");
    assert.equal(skipped.length, 2);
    assert.ok(skipped.every((row) => row.status === "skip" && row.reason.includes("WeakRef")));
    const module = await prepare("module", "flags: [module]", "export default 1;");
    assert.equal(module[0].variant, "module");
    assert.equal(module[0].status, "skip");
    assert.equal(
        skipReason({ flags: [], features: ["unknown-new-feature"] }, "test/a.js", policy),
        null,
    );
});

test("bad metadata and missing includes are input errors, never skips", async () => {
    const bad = await prepare("bad", "flags: [onlyStrict, noStrict]", "");
    assert.equal(bad[0].status, "input-error");
    const missing = await prepare("missing", "includes: [missing.js]", "");
    assert.equal(missing.length, 2);
    assert.ok(missing.every((row) => row.status === "input-error"));
    const traversal = await prepare("traversal", "includes: [../test/raw.js]", "");
    assert.equal(traversal[0].status, "input-error");
});

test("async planning loads completion before includes and retains unsupported host skips", async () => {
    await writeFile(
        join(corpus, "harness/async-helper.js"),
        "assert.sameValue(typeof $DONE, 'function');",
    );
    const rows = await prepare(
        "async-plan",
        "flags: [async]\nincludes: [async-helper.js]",
        "$DONE();",
    );
    assert.deepEqual(
        rows[0].inputs.map((input) => input.unit.path),
        [
            "harness/assert.js",
            "harness/sta.js",
            "harness/doneprintHandle.js",
            "harness/async-helper.js",
            "test/async-plan.js",
        ],
    );
    for (const row of rows) {
        assert.equal(row.async, true);
        assert.equal((await executeTest(row, execution)).status, "pass");
    }
    for (const [name, flags, source, reason] of [
        ["async-host", "[async]", "$262.createRealm(); $DONE();", "profile:test262-host-services"],
        ["unflagged-done", "[]", "$DONE();", "profile:test262-host-services"],
        ["async-module", "[async, module]", "$DONE();", "profile:module"],
        ["async-agent", "[async, CanBlockIsTrue]", "$DONE();", "profile:CanBlockIsTrue"],
    ]) {
        const skipped = await prepare(name, `flags: ${flags}`, source);
        assert.ok(
            skipped.every((row) => row.status === "skip" && row.reason === reason),
            name,
        );
    }
});

test("async driver requires exactly one success and drains jobs through completion", async () => {
    const cases = [
        ["sync-done", "$DONE();", "pass"],
        ["promise-done", "Promise.resolve().then(function(){ $DONE(); });", "pass"],
        ["await-done", "async function f(){ await 1; await 2; } f().then($DONE, $DONE);", "pass"],
        ["falsy-done", "$DONE(false);", "pass"],
        ["failure", "$DONE(new Test262Error('failed'));", "fail", "reported-failure"],
        ["primitive-failure", "$DONE('failed');", "fail", "reported-failure"],
        [
            "rejected",
            "Promise.reject(new Test262Error('failed')).then($DONE, $DONE);",
            "fail",
            "reported-failure",
        ],
        ["duplicate", "$DONE(); $DONE();", "fail", "duplicate-completion"],
        [
            "later-duplicate",
            "$DONE(); Promise.resolve().then($DONE);",
            "fail",
            "duplicate-completion",
        ],
        [
            "later-failure",
            "$DONE(); Promise.resolve().then(function(){ $DONE('late'); });",
            "fail",
            "reported-failure",
        ],
        [
            "failure-then-success",
            "$DONE('early'); Promise.resolve().then($DONE);",
            "fail",
            "reported-failure",
        ],
        ["missing", "Promise.resolve(1);", "fail", "missing-completion"],
        ["pending", "new Promise(function(){}).then($DONE);", "fail", "missing-completion"],
        ["sync-throw", "$DONE(); throw new Test262Error('late');", "fail"],
        ["failure-format-throw", "$DONE({ get name(){ throw new TypeError(); }});", "fail"],
        [
            "print-protocol",
            "print({toString:function(){return 'Test262:AsyncTestComplete';}});",
            "pass",
        ],
        ["unrelated-print", "print('diagnostic');", "fail", "missing-completion"],
        [
            "late-job-throw",
            `
            var p = Promise.resolve();
            p.constructor = { [Symbol.species]: function(executor) {
                executor(function(){ throw new TypeError('job failure'); }, function(){});
            }};
            p.then(function(){});
            $DONE();`,
            "fail",
            "job-throw",
        ],
        [
            "late-limit",
            "$DONE(); Promise.resolve().then(function(){ while(true){} });",
            "resource-limit",
            "steps",
        ],
        [
            "job-cycle",
            "$DONE(); function again(){ Promise.resolve().then(again); } again();",
            "resource-limit",
            "steps",
        ],
    ];
    for (const [name, source, status, reason] of cases) {
        const rows = await prepare(`async-${name}`, "flags: [async]", source);
        for (const row of rows) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, status, name + JSON.stringify(result));
            if (reason !== undefined) {
                assert.equal(result.reason, reason, name);
            }
        }
    }
});

test("async completion does not hide harness errors or satisfy negative expectations", async () => {
    await writeFile(join(corpus, "harness/async-broken.js"), "$DONE(); throw new TypeError();");
    const broken = await prepare(
        "async-broken",
        "flags: [async]\nincludes: [async-broken.js]",
        "$DONE();",
    );
    assert.equal((await executeTest(broken[0], execution)).status, "harness-error");
    await writeFile(
        join(corpus, "harness/async-queued.js"),
        "Promise.resolve().then(function(){ $DONE('harness job'); });",
    );
    const queued = await prepare(
        "async-queued",
        "flags: [async]\nincludes: [async-queued.js]",
        "$DONE();",
    );
    assert.equal((await executeTest(queued[0], execution)).reason, "reported-failure");
    for (const [name, negative, source, status] of [
        ["parse", "parse", "return; $DONE('must not run');", "pass"],
        ["runtime", "runtime", "$DONE(new SyntaxError());", "fail"],
        ["missing-negative", "runtime", "Promise.resolve();", "fail"],
    ]) {
        const rows = await prepare(
            `async-negative-${name}`,
            `flags: [async]\nnegative:\n  phase: ${negative}\n  type: SyntaxError`,
            source,
        );
        for (const row of rows) {
            const result = await executeTest(row, execution);
            assert.equal(result.status, status, JSON.stringify(result));
            if (negative === "parse") {
                assert.equal(result.observation.testBodyEvaluated, false);
            }
        }
    }
});

test("async failure diagnostics preserve the first report and bound guest text", async () => {
    const rows = await prepare(
        "async-diagnostic",
        "flags: [async]",
        "$DONE('x'.repeat(5000)); $DONE('second');",
    );
    const result = await executeTest(rows[0], execution);
    assert.equal(result.status, "fail");
    assert.equal(result.reason, "reported-failure");
    const diagnostic = result.observation.result.diagnostic;
    assert.equal(diagnostic.length, 1000);
    assert.ok(diagnostic.startsWith("Test262:AsyncTestFailure:Test262Error: xxx"));
    assert.ok(!diagnostic.includes("second"));
});

test("async results are bound to the requested action and validate failure provenance", async () => {
    const rows = await prepare("async-protocol", "flags: [async]", "1;");
    const row = rows[0];
    const result = await executeTest(row, execution);
    const binding = createBinding(row, defaultLimits);
    const child = {
        ...result.observation,
        nonce: binding.nonce,
        requestSha256: binding.requestSha256,
    };
    const encode = (value) => Buffer.from(JSON.stringify(value));
    assert.equal(
        parseScriptDriverResult(encode(child), binding).result.reasonCode,
        "missing-completion",
    );
    const sync = createBinding({ ...row, async: false }, defaultLimits);
    assert.throws(
        () =>
            parseScriptDriverResult(
                encode({
                    ...child,
                    nonce: sync.nonce,
                    requestSha256: sync.requestSha256,
                }),
                sync,
            ),
        /protocol/,
    );
    assert.throws(
        () =>
            parseScriptDriverResult(
                encode({
                    ...child,
                    result: { kind: "async-failure", reasonCode: "job-throw" },
                }),
                binding,
            ),
        /protocol/,
    );
});

test("current corpus raw modules and CR-only metadata preserve source bytes", async () => {
    const module = await prepare("raw-module", "flags: [module, raw]", "#!");
    assert.equal(module[0].status, "skip");
    assert.equal(module[0].variant, "module");
    const text = "/*---\rdescription: CR-only source\rflags: [noStrict]\r---*/\r1;";
    await writeFile(join(corpus, "test/cr.js"), text);
    const rows = await store.prepare("test/cr.js", policy);
    assert.equal(rows[0].inputs.at(-1).text, text);
});

test("real driver retains assertions, negative type/phase and Realm isolation", async () => {
    const controls = await checkHarness(store, execution, true);
    assert.ok(
        controls.every((control) => control.status === "pass"),
        JSON.stringify(controls),
    );
    const cases = [
        ["positive", "", "assert.sameValue(1 + 1, 2);", "pass"],
        ["assertion", "", "assert.sameValue(1, 2);", "fail"],
        [
            "negative",
            "negative:\n  phase: runtime\n  type: TypeError",
            "throw new TypeError();",
            "pass",
        ],
        [
            "wrong-type",
            "negative:\n  phase: runtime\n  type: TypeError",
            "throw new RangeError();",
            "fail",
        ],
        [
            "engine-reference-error",
            "negative:\n  phase: runtime\n  type: ReferenceError",
            "missingBinding;",
            "pass",
        ],
        [
            "engine-type-error",
            "negative:\n  phase: runtime\n  type: TypeError",
            "null.value;",
            "pass",
        ],
        ["parse", "negative:\n  phase: parse\n  type: SyntaxError", "return;", "pass"],
        [
            "wrong-phase",
            "negative:\n  phase: parse\n  type: SyntaxError",
            "throw new SyntaxError();",
            "fail",
        ],
        ["isolated", "", "assert.sameValue(typeof leaked, 'undefined'); var leaked = 1;", "pass"],
    ];
    for (const [name, frontmatter, source, expected] of cases) {
        const rows = await prepare(name, frontmatter, source);
        const results = await mapConcurrent(rows, 2, (row) => executeTest(row, execution));
        assert.deepEqual(
            results.map((result) => result.status),
            [expected, expected],
            name + JSON.stringify(results),
        );
    }
});

test("harness errors and unsupported diagnostics cannot satisfy negative tests", async () => {
    await writeFile(join(corpus, "harness/broken.js"), "throw new TypeError();");
    const rows = await prepare(
        "broken-harness",
        "includes: [broken.js]\nnegative:\n  phase: runtime\n  type: TypeError",
        "throw new TypeError();",
    );
    const result = await executeTest(rows[0], execution);
    assert.equal(result.status, "harness-error");
    assert.equal(
        classifyResult(
            {
                operation: { stage: "test" },
                result: { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            },
            { phase: "parse", type: "SyntaxError" },
        ).status,
        "unsupported",
    );
});

test("transport distinguishes timeout, crash, output cap, spawn error and cancellation", async () => {
    const script = join(directory, "transport.mjs");
    await writeFile(
        script,
        `
const mode = process.argv[2];
if (mode === "hang") setInterval(() => {}, 1000);
if (mode === "crash") process.exitCode = 7;
if (mode === "output") process.stdout.write("x".repeat(10000));
`,
    );
    for (const [mode, expected] of [
        ["hang", "timeout"],
        ["crash", "crash"],
        ["output", "output-limit"],
    ]) {
        const result = await runProcess(process.execPath, [script, mode], {
            wallMs: 500,
            outputBytes: 100,
        });
        assert.equal(result.status, expected);
        assert.ok(result.output.length <= 100);
    }
    const absent = await runProcess(join(directory, "missing.exe"), [], defaultLimits);
    assert.equal(absent.status, "harness-error");
    const controller = new AbortController();
    controller.abort();
    const cancelled = await runProcess(
        process.execPath,
        [script, "hang"],
        defaultLimits,
        controller.signal,
    );
    assert.equal(cancelled.status, "cancelled");
});

test("missing and malformed result files fail closed", async () => {
    const rows = await prepare("protocol", "flags: [raw]", "1;");
    const script = join(directory, "bad-driver.mjs");
    await writeFile(
        script,
        "import {writeFileSync} from 'node:fs'; writeFileSync(process.argv[7], '{}');",
    );
    const malformed = await executeTest(rows[0], {
        ...execution,
        command: process.execPath,
        prefix: [script],
    });
    assert.equal(malformed.status, "harness-error");
    await writeFile(script, "");
    const missing = await executeTest(rows[0], {
        ...execution,
        command: process.execPath,
        prefix: [script],
    });
    assert.equal(missing.status, "harness-error");
});

test("a valid result cannot override a later crash or output overflow", async () => {
    const rows = await prepare("late-fault", "flags: [raw]", "1;");
    const script = join(directory, "late-fault.mjs");
    const delegate = `import {spawnSync} from 'node:child_process';
spawnSync(${JSON.stringify(execution.command)}, ${JSON.stringify(execution.prefix)}.concat(process.argv.slice(2)), {stdio:'inherit'});`;
    for (const [fault, status] of [
        ["process.exitCode = 7;", "crash"],
        ["process.stdout.write('x'.repeat(10000));", "output-limit"],
    ]) {
        await writeFile(script, delegate + fault);
        const result = await executeTest(rows[0], {
            ...execution,
            command: process.execPath,
            prefix: [script],
            limits: { ...defaultLimits, outputBytes: 100 },
        });
        assert.equal(result.status, status);
    }
});

test("summary keeps denominators and CLI rejects invalid scheduling controls", () => {
    assert.deepEqual(
        summarize([{ status: "pass" }, { status: "skip" }, { status: "unsupported" }]),
        {
            selected: 3,
            knownVariants: 3,
            unknownVariantFiles: 0,
            counts: { pass: 1, skip: 1, unsupported: 1 },
            exitCode: 1,
        },
    );
    assert.equal(summarize([{ status: "crash" }]).exitCode, 2);
    assert.equal(summarize([{ status: "input-error", variant: null }]).unknownVariantFiles, 1);
    assert.equal(summarize([{ status: "pass" }, { status: "skip" }]).exitCode, 0);
    for (const args of [
        ["--jobs", "0"],
        ["--jobs", "1.5"],
        ["--timeout", "Infinity"],
        ["--oops"],
    ]) {
        assert.throws(() => options(args));
    }
});
