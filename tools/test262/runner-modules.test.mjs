import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { inputStore } from "./runner-input.mjs";
import { createBinding, defaultLimits, executeTest, checkHarness } from "./runner-execute.mjs";
import { parseScriptDriverResult } from "./script-driver-result.mjs";
import { checkModuleHarness } from "./runner-module-controls.mjs";

const scratch = resolve("build/test262-module-runner-tests");
await mkdir(scratch, { recursive: true });
const directory = await mkdtemp(join(scratch, "run-"));
const corpus = join(directory, "corpus");
await mkdir(join(corpus, "test"), { recursive: true });
await mkdir(join(corpus, "harness"));
for (const name of ["assert.js", "sta.js", "doneprintHandle.js"]) {
    await writeFile(
        join(corpus, "harness", name),
        await readFile(`test/fixtures/harness-bundle/${name}`),
    );
}
const fixtures = {
    "counter_FIXTURE.js": "export let count=1;export function next(){return ++count;}",
    "throw_FIXTURE.js": "await 0;\nthrow new RangeError('dependency');",
    "syntax_FIXTURE.js": "export const missing;",
    "data_FIXTURE.json": '{"answer":42,"__proto__":7}',
    "large_FIXTURE.js": "//" + "a".repeat(100001),
    "deep_FIXTURE.js": "export const value=" + "(".repeat(140) + "0" + ")".repeat(140) + ";",
};
for (const [path, text] of Object.entries(fixtures)) {
    await writeFile(join(corpus, "test", path), text);
}
const cases = [
    ["source-limit", "flags: [module]", "import './large_FIXTURE.js';", "resource-limit"],
    ["parse-depth", "flags: [module]", "import './deep_FIXTURE.js';", "resource-limit"],
    [
        "live",
        "flags: [module]",
        "import {count,next} from './counter_FIXTURE.js'; assert.sameValue(count,1); next(); await 0; assert.sameValue(count,2);",
        "pass",
    ],
    [
        "self",
        "flags: [module]",
        "import * as self from './self.js'; export const value=7; assert.sameValue(self.value,7); assert.sameValue(this,undefined);",
        "pass",
    ],
    [
        "runtime",
        "flags: [module]\nnegative:\n  phase: runtime\n  type: RangeError",
        "import './throw_FIXTURE.js';",
        "pass",
    ],
    [
        "resolution",
        "flags: [module]\nnegative:\n  phase: resolution\n  type: SyntaxError",
        "import {missing} from './counter_FIXTURE.js'; throw new Test262Error('body ran');",
        "pass",
    ],
    [
        "dependency-syntax",
        "flags: [module]\nnegative:\n  phase: resolution\n  type: SyntaxError",
        "import './syntax_FIXTURE.js';",
        "pass",
    ],
    [
        "parse",
        "flags: [module]\nnegative:\n  phase: parse\n  type: SyntaxError",
        "export const value;",
        "pass",
    ],
    ["pending", "flags: [module]", "await new Promise(()=>{});", "fail"],
    [
        "async",
        "flags: [module, async]",
        "const ns=await import('./counter_FIXTURE.js'); assert.sameValue(ns.count,1); $DONE();",
        "pass",
    ],
    ["duplicate", "flags: [module, async]", "await 0; $DONE(); $DONE();", "fail"],
    [
        "raw",
        "flags: [module, raw]",
        "if(typeof assert!=='undefined')throw new Error('raw harness'); await 0; export default 1;",
        "pass",
    ],
    [
        "json",
        "flags: [module]",
        "import data from './data_FIXTURE.json' with {type:'json'}; assert.sameValue(data.answer,42); assert.sameValue(data.__proto__,7);",
        "pass",
    ],
    [
        "dynamic",
        "flags: [async]",
        "import('./'+'counter_FIXTURE.js').then(ns=>{assert.sameValue(ns.next(),2);$DONE();},$DONE);",
        "pass",
    ],
    [
        "missing",
        "flags: [async]",
        "import('./missing_FIXTURE.js').then(()=>$DONE('unexpected module'),e=>{assert.sameValue(e.constructor,TypeError);$DONE();});",
        "pass",
    ],
    [
        "realm",
        "flags: [module]",
        "import {next} from './counter_FIXTURE.js'; assert.sameValue(next(),2); const child=$262.createRealm();child.evalScript(\"globalThis.promise=Function(\\\"return import('./counter_FIXTURE.js')\\\")();\");const ns=await child.global.promise;assert.sameValue(ns.count,1);",
        "pass",
    ],
    [
        "wrong-runtime-phase",
        "flags: [module]\nnegative:\n  phase: runtime\n  type: SyntaxError",
        "import {missing} from './counter_FIXTURE.js';",
        "fail",
    ],
    [
        "wrong-resolution-phase",
        "flags: [module]\nnegative:\n  phase: resolution\n  type: RangeError",
        "import './throw_FIXTURE.js';",
        "fail",
    ],
];
for (const [name, metadata, source] of cases) {
    await writeFile(
        join(corpus, "test", `${name}.js`),
        `/*---\ndescription: module runner regression\n${metadata}\n---*/\n${source}`,
    );
}
const sources = join(directory, "sources");
await mkdir(sources);
const store = inputStore(corpus, sources);
const moduleInputs = await store.freezeModules();
// Both direct tests and dependencies must continue to use the captured bytes.
await writeFile(join(corpus, "test/counter_FIXTURE.js"), "throw new Error('mutable corpus read');");
const execution = {
    command: process.env.RIFT_TEST262_TEST_DRIVER ?? process.execPath,
    prefix: process.env.RIFT_TEST262_TEST_DRIVER
        ? []
        : [resolve("build/node/src/host/script-observation-driver.js")],
    directory,
    limits: defaultLimits,
    moduleInputs,
};
const results = new Map();
for (const [name, _metadata, _source, status] of cases) {
    test(`module runner: ${name}`, async () => {
        const rows = await store.prepare(`test/${name}.js`, { features: {} });
        for (const row of rows) {
            assert.equal(row.status, undefined, JSON.stringify(row));
            const result = await executeTest(row, execution);
            assert.equal(result.status, status, JSON.stringify(result));
            results.set(name, { row, result });
            if (name === "pending") {
                assert.equal(result.observation.result.reasonCode, "pending-module");
            }
            if (name === "runtime") {
                assert.equal(result.observation.source.unitId.startsWith("module-source"), true);
                assert.equal(result.observation.result.constructor.name, "RangeError");
            }
            if (name === "resolution" || name === "dependency-syntax") {
                assert.equal(result.observation.operation.phase, "instantiation");
                assert.equal(result.observation.testBodyEvaluated, false);
            }
            if (name === "raw") {
                assert.equal(row.inputs.length, 1);
            }
        }
    });
}

test("module-enabled execution retains the independent harness controls", async () => {
    const controls = [
        ...(await checkHarness(store, execution, true)),
        ...(await checkModuleHarness(store, execution)),
    ];
    assert.ok(controls.length > 0);
    assert.ok(
        controls.every((control) => control.status === "pass"),
        JSON.stringify(controls),
    );
});

test("module decoder binds the snapshot and authenticates every dependency occurrence", () => {
    const { row, result } = results.get("live");
    const binding = createBinding(row, defaultLimits, moduleInputs);
    binding.nonce = result.observation.nonce;
    binding.requestSha256 = result.observation.requestSha256;
    const decode = (value, supplied = moduleInputs, test262 = true) =>
        parseScriptDriverResult(Buffer.from(JSON.stringify(value)), binding, test262, supplied);
    assert.deepEqual(decode(result.observation), result.observation);
    assert.throws(() => decode(result.observation, null));
    assert.throws(() => decode(result.observation, { ...moduleInputs, sha256: "0".repeat(64) }));
    assert.throws(() => decode(result.observation, moduleInputs, false));
    for (const mutate of [
        (entry) => {
            entry.text += " changed";
        },
        (entry) => {
            entry.modulePath = "test/unknown.js";
        },
        (entry) => {
            entry.modulePath = "../outside.js";
        },
        (entry) => {
            delete entry.modulePath;
        },
        (entry) => {
            entry.id = "dynamic-source0";
        },
    ]) {
        const forged = structuredClone(result.observation);
        mutate(forged.host.sources[0]);
        assert.throws(() => decode(forged));
    }
    assert.throws(() => createBinding(row, defaultLimits));
});

test("changed snapshot dependencies cannot produce an accepted result", async () => {
    const path = join(moduleInputs.directory, "test/counter_FIXTURE.js");
    const original = await readFile(path);
    try {
        await writeFile(
            path,
            "export let count=1; export function next(){return ++count;} // changed bytes",
        );
        const { row } = results.get("live");
        assert.equal((await executeTest(row, execution)).status, "harness-error");
    } finally {
        await writeFile(path, original);
    }
});
