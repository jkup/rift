import { check } from "./support/check.js";
import { readFileSync } from "node:fs";
import { ModuleSourceHost } from "../src/host/module-source-host.js";
import { evaluateModuleGraph } from "../src/module-record.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import {
    normal,
    resourceFailure,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../src/runtime.js";
import type { Location } from "../src/syntax.js";
import type { ModuleRequest } from "../src/module-syntax.js";

const realm = new Realm((_line: string) => {}, "script");
const session = createScriptSession({ maxSteps: 1000000, maxCalls: 64 });
const loc: Location = { line: 1, column: 1 };
let steps = 0;
let limit = 1000000;
const context: OperationContext = {
    realm,
    call: (_callee: Value, _receiver: Value, _args: Value[], _loc: Location): ValueCompletion => {
        throw new Error("unexpected preparation call");
    },
    tick: (site: Location): ValueCompletion => {
        steps++;
        return steps > limit
            ? resourceFailure("steps", steps, limit, "load budget", site)
            : normal();
    },
};
let reads = 0;
const files = new ModuleSourceHost(
    realm,
    (referrer: string, request: ModuleRequest): string | null =>
        request.specifier.startsWith("./")
            ? referrer.slice(0, referrer.lastIndexOf("/") + 1) + request.specifier.slice(2)
            : null,
    (id: string): string | null => {
        reads++;
        return readFileSync(id, "utf8");
    },
);
files.install();
const id = "test/fixtures/modules/main.mjs";
const root = files.prepare({ id, text: readFileSync(id, "utf8") }, context, loc);
if (root.type !== "normal") {
    throw new Error("prepare file module");
}
check(
    evaluateModuleGraph(session, root.module).completion.type === "normal",
    "load and evaluate files",
);
check(reads === 1 && root.module.loaded && root.module.linked, "one dependency read");
check(root.module.namespace !== null, "file namespace");
if (root.module.namespace !== null) {
    realm.globalObject.bootstrapDefine("ns", {
        value: { kind: "object", object: root.module.namespace },
        configurable: true,
    });
}
const observer = prepareBoundedScript(
    { id: "observer", text: "ns.read()===1 && ns.next()===2 && ns.read()===2" },
    realm,
);
if (observer.kind !== "ready") {
    throw new Error("prepare observer");
}
const observed = evaluateScript(session, observer.record).completion;
check(
    observed.type === "normal" && observed.value.kind === "boolean" && observed.value.value,
    "two-file live bindings",
);
check(
    evaluateModuleGraph(session, root.module).completion.type === "normal" && reads === 1,
    "cached file graph",
);
const cached = files.prepare({ id, text: "throw 'replacement';" }, context, loc);
check(cached.type === "normal" && cached.module === root.module, "canonical source identity");

const sources = new Map<string, string>();
let memoryReads = 0;
let byteReads = 0;
const storage = new ArrayBuffer(5);
const binary = new Uint8Array(storage, 1, 3);
binary[0] = 255;
binary[2] = 128;
const memory = new ModuleSourceHost(
    realm,
    (_referrer: string, request: ModuleRequest): string | null => request.specifier,
    (sourceId: string): string | null => {
        memoryReads++;
        return sources.get(sourceId) ?? null;
    },
    (sourceId: string): Uint8Array | null => {
        byteReads++;
        return sourceId === "binary" ? binary : null;
    },
);
memory.install();
const retry = memory.prepare(
    { id: "retry", text: "import {value} from 'later'; export const read=()=>value;" },
    context,
    loc,
);
if (retry.type !== "normal") {
    throw new Error("prepare retry");
}
const failed = evaluateModuleGraph(session, retry.module);
check(
    failed.phase === "instantiation" &&
        failed.completion.type === "throw" &&
        failed.completion.diagnostic.name === "TypeError",
    "missing dependency",
);
check(!retry.module.loaded && !retry.module.linked, "failed load remains retryable");
sources.set("later", "export const value=7;");
check(evaluateModuleGraph(session, retry.module).completion.type === "normal", "retry load");
check(memoryReads === 2, "missing source retried once");
sources.set("cycle-b", "import 'cycle-a'; export const value=8;");
const cycle = memory.prepare(
    { id: "cycle-a", text: "import {value} from 'cycle-b'; export {value};" },
    context,
    loc,
);
if (cycle.type !== "normal") {
    throw new Error("prepare cycle");
}
check(evaluateModuleGraph(session, cycle.module).completion.type === "normal", "cyclic loading");
check(memoryReads === 3, "cycle uses registered root");

const syntax = memory.prepare({ id: "invalid", text: "let a; let a;" }, context, loc);
check(
    syntax.type === "throw" &&
        syntax.diagnostic.name === "SyntaxError" &&
        syntax.origin.kind === "engine-diagnostic",
    "module early error",
);
const unsupported = memory.prepare({ id: "proposal", text: "@veto class C{}" }, context, loc);
check(
    unsupported.type === "throw" &&
        unsupported.origin.kind === "unsupported-operation" &&
        unsupported.origin.capabilityCode === "runtime.module-source",
    "unsupported module source",
);
limit = steps + 1;
const stopped = memory.prepare({ id: "budget", text: "export const value=1;" }, context, loc);
check(stopped.type === "throw" && stopped.origin.kind === "resource-limit", "source load budget");
check(realm.modules.source("budget") === null, "failed source not cached");
const bytes: ModuleRequest = {
    specifier: "binary",
    attributes: [{ key: "type", value: "bytes" }],
};
const noBytes = files.load(
    observer.record,
    { specifier: "./binary", attributes: bytes.attributes },
    context,
    loc,
);
check(
    noBytes.type === "throw" && noBytes.diagnostic.name === "TypeError" && reads === 1,
    "a host without raw byte access cannot fall back to its text reader",
);
for (const available of [1, binary.length]) {
    limit = steps + available;
    const failedRead = memory.load(observer.record, bytes, context, loc);
    check(
        failedRead.type === "throw" && failedRead.origin.kind === "resource-limit",
        "byte source and allocation share the execution budget",
    );
    check(realm.modules.source("binary", "bytes") === null, "failed byte load not cached");
}
limit = 1000000;
const recovered = memory.load(observer.record, bytes, context, loc);
check(recovered.type === "normal", "retry byte load");
binary[0] = 1;
const byteObserver = prepareBoundedScript(
    {
        id: "byte-observer",
        text: "var image; import('binary',{with:{type:'bytes'}}).then(ns=>image=ns.default);",
    },
    realm,
);
if (byteObserver.kind !== "ready") {
    throw new Error("prepare byte import");
}
check(evaluateScript(session, byteObserver.record).completion.type === "normal", "byte import");
const byteJobs = drainScriptJobs(session);
check(!byteJobs.fatal && byteJobs.failures.length === 0, "byte import jobs");
const verify = prepareBoundedScript(
    { id: "verify", text: "image.buffer.immutable && image.toHex()==='ff0080'" },
    realm,
);
if (verify.kind !== "ready") {
    throw new Error("prepare byte observer");
}
const snapshot = evaluateScript(session, verify.record).completion;
check(
    snapshot.type === "normal" && snapshot.value.kind === "boolean" && snapshot.value.value,
    "byte import copies only the supplied view and isolates guest storage from later host writes",
);
check(byteReads === 3 && memoryReads === 3, "byte retry cached separately from text");
const attribute = memory.prepare(
    { id: "attribute", text: "import 'never' with {unsupported:'x'};" },
    context,
    loc,
);
if (attribute.type !== "normal") {
    throw new Error("prepare attribute");
}
const badAttribute = evaluateModuleGraph(session, attribute.module).completion;
check(
    badAttribute.type === "throw" &&
        badAttribute.diagnostic.name === "SyntaxError" &&
        memoryReads === 3,
    "unsupported static attributes precede loading",
);
const deep = memory.prepare({ id: "deep", text: "import 'chain0';" }, context, loc);
if (deep.type !== "normal") {
    throw new Error("prepare deep graph");
}
for (let index = 0; index < 1000; index++) {
    sources.set(
        "chain" + index,
        index === 999 ? "export const value=1;" : "import 'chain" + (index + 1) + "';",
    );
}
check(
    evaluateModuleGraph(session, deep.module).completion.type === "normal",
    "deep loading and evaluation",
);

let resolutions = 0;
const phases = new ModuleSourceHost(
    realm,
    (_referrer: string, request: ModuleRequest): string | null => {
        resolutions++;
        return request.specifier + request.attributes[1].value;
    },
    (_id: string): string | null => "export const value=42;",
);
phases.install();
realm.modules.supportedAttributes.add("mode");
realm.modules.supportedAttributes.add("zone");
const mixed = phases.prepare(
    {
        id: "mixed",
        text:
            "import defer * as lazy from 'shared' with {zone:'a',mode:'x'};" +
            "import * as other from 'shared' with {mode:'x',zone:'b'};" +
            "import * as eager from 'shared' with {mode:'x',zone:'a'};" +
            "import defer * as again from 'shared' with {zone:'b',mode:'x'};",
    },
    context,
    loc,
);
if (mixed.type !== "normal") {
    throw new Error("prepare mixed phases");
}
check(evaluateModuleGraph(session, mixed.module).completion.type === "normal", "mixed phases");
check(resolutions === 2, "resolve once per specifier and attribute set across phases");
const first = mixed.module.dependency(0);
const second = mixed.module.dependency(1);
check(
    first !== second &&
        first === mixed.module.dependency(2) &&
        second === mixed.module.dependency(3),
    "phase-specific requests retain shared targets in source order",
);
const manual = phases.prepare(
    { id: "manual", text: "import defer * as ns from 'dep'; import 'dep';" },
    context,
    loc,
);
if (manual.type !== "normal") {
    throw new Error("prepare manual connections");
}
manual.module.connect(1, first);
check(manual.module.loadedDependency(0) === first, "either phase can supply the shared target");
let conflict = false;
try {
    manual.module.connect(0, second);
} catch (error) {
    conflict = error instanceof Error && error.message === "module request already resolved";
}
check(conflict && manual.module.dependency(0) === first, "conflicting phase targets denied");
const jobs = drainScriptJobs(session);
check(
    !jobs.fatal && jobs.failures.length === 0 && session.inspect().active === null,
    "loaded graph cleanup",
);
console.log("Module loading passed");
