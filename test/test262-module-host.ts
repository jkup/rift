import { check } from "./support/check.js";
import { readFileSync } from "node:fs";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript, type ExecutableScript } from "../src/script-record.js";
import { prepareModule, evaluateModuleGraph } from "../src/module-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { Test262Host } from "../src/host/test262-host.js";
import { resolveTest262Module } from "../src/host/test262-module-path.js";
import { evaluateModuleObserved, inspectModuleEvaluation } from "../src/script-throw-inspection.js";

const rootPath = "test/fixtures/modules/main.mjs";
check(
    resolveTest262Module(rootPath, "./counter.mjs") === "test/fixtures/modules/counter.mjs",
    "relative path",
);
check(
    resolveTest262Module(rootPath, "./sub/../counter.mjs") === "test/fixtures/modules/counter.mjs",
    "normalized path",
);
check(
    resolveTest262Module(rootPath, "../modules/counter.mjs") ===
        "test/fixtures/modules/counter.mjs",
    "parent path",
);
for (const specifier of [
    "../../../harness/assert.js",
    "../../../../outside.js",
    "./C:/outside.js",
    "./..\\outside.js",
    "./bad\0.js",
    "/absolute.js",
    "bare",
]) {
    check(resolveTest262Module(rootPath, specifier) === null, "reject " + specifier);
}

const realm = new Realm((_line: string) => {}, "script");
const session = createScriptSession({ maxSteps: 1000000, maxCalls: 64 });
const records = new Map<ExecutableScript, string>();
const realms = new Map<Realm, string>();
realms.set(realm, "test");
const host = new Test262Host(
    session,
    records,
    realms,
    (_text: string) => {},
    (path: string): string => readFileSync(path, "utf8"),
);
host.install(realm);
const main = prepareModule({ id: "u0", text: readFileSync(rootPath, "utf8") }, realm);
if (main.kind !== "ready") {
    throw new Error("prepare module entry");
}
records.set(main.record, "u0");
host.registerScript(main.record, rootPath);
check(
    evaluateModuleGraph(session, realm.modules.record(main.record)).completion.type === "normal",
    "entry evaluation",
);
check(host.sources.length === 1, "only the dependency was read");
check(
    host.sources[0].modulePath === "test/fixtures/modules/counter.mjs",
    "dependency registration",
);

let serial = 0;
function run(text: string): void {
    const id = "observer" + serial++;
    const prepared = prepareBoundedScript({ id, text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare host observer");
    }
    records.set(prepared.record, id);
    host.registerScript(prepared.record, "test/fixtures/modules/observer.js");
    const result = evaluateScript(session, prepared.record);
    check(result.completion.type === "normal", "observer evaluation: " + text);
    const jobs = drainScriptJobs(session);
    check(!jobs.fatal && jobs.failures.length === 0, "observer jobs: " + text);
}

run(
    "globalThis.done=0; import('./main.mjs').then(ns=>{if(ns.read()!==1 || ns.next()!==2)throw new Error('live state');done++;});",
);
run("if(done!==1)throw new Error('first import');");
check(host.sources.length === 1, "entry cache shared with dynamic import");
run(
    "import('./sub/../counter.mjs').then(ns=>{if(ns.count!==2)throw new Error('canonical cache');done++;});",
);
check(host.sources.length === 1, "normalized dependency cache");
run(
    "globalThis.child=$262.createRealm(); child.evalScript(\"globalThis.value=0;import('./main.mjs').then(ns=>{value=ns.next();});\");",
);
run("if(child.global.value!==2)throw new Error('child module state');");
run("import('./main.mjs').then(ns=>{if(ns.next()!==3)throw new Error('separate child state');});");
const evaluated =
    "Function(\"return import('./counter.mjs')\")().then(ns=>{if(ns.count!==3)throw new Error('eval referrer');done++;});";
run("$262.evalScript(" + JSON.stringify(evaluated) + ");");
run(
    "import('./value.json',{with:{type:'json'}}).then(ns=>{if(ns.default.answer!==42 || ns.default.__proto__!==7)throw new Error('JSON');done++;});",
);
run(
    "import('./missing.js').then(()=>{throw new Error('missing resolved');}, e=>{if(!(e instanceof TypeError))throw e;done++;});",
);
run(
    "import('../../../../outside.js').then(()=>{throw new Error('outside resolved');}, e=>{if(!(e instanceof TypeError))throw e;done++;});",
);
run("if(done!==6)throw new Error('all import handlers ran');");
const registrations = host.registrations();
check(registrations.realms.length === 1, "child Realm registration");
check(
    registrations.sources.some(
        (entry, _index, _array) => entry.modulePath === "test/fixtures/modules/value.json",
    ),
    "JSON bytes registered",
);
for (const entry of registrations.sources) {
    check(entry.parent.location.line > 0 && entry.parent.location.column > 0, "registered parent");
}

// Constructor inspection can call exports while retaining the entry throw.
const failure = prepareModule(
    {
        id: "failure",
        text: "import {increment} from './counter.mjs'; await 0; throw {get constructor(){increment(); return TypeError;}};",
    },
    realm,
);
if (failure.kind !== "ready") {
    throw new Error("prepare observed module");
}
records.set(failure.record, "failure");
host.registerScript(failure.record, "test/fixtures/modules/failure.js");
evaluateModuleObserved(session, realm.modules.record(failure.record));
drainScriptJobs(session);
const observed = inspectModuleEvaluation(session, realm.modules.record(failure.record));
check(
    observed?.inspection?.kind === "available" && observed.inspection.name === "TypeError",
    "module getter inspection",
);
if (observed?.source === null || observed?.source === undefined) {
    throw new Error("missing module failure source");
}
check(host.site(observed.source).unitId === "failure", "entry throw occurrence");
run("import('./counter.mjs').then(ns=>{if(ns.count!==4)throw new Error('getter export call');});");

run("import('./failure.mjs').then(ns=>ns.nested());");
run("if(nestedCount!==4)throw new Error('module evalScript parent');");
const dependency = prepareModule(
    { id: "dependency-failure", text: "import {fail} from './failure.mjs'; await 0; fail();" },
    realm,
);
if (dependency.kind !== "ready") {
    throw new Error("prepare dependency failure");
}
records.set(dependency.record, "dependency-failure");
host.registerScript(dependency.record, "test/fixtures/modules/dependency-failure.js");
evaluateModuleObserved(session, realm.modules.record(dependency.record));
drainScriptJobs(session);
const dependencyFailure = inspectModuleEvaluation(session, realm.modules.record(dependency.record));
check(
    dependencyFailure?.inspection?.kind === "available" &&
        dependencyFailure.inspection.name === "RangeError",
    "dependency error type",
);
if (dependencyFailure?.source === null || dependencyFailure?.source === undefined) {
    throw new Error("missing dependency throw source");
}
const site = host.site(dependencyFailure.source);
check(site.unitId.startsWith("module-source"), "dependency occurrence identity");
check(
    host
        .registrations()
        .sources.some(
            (entry, _index, _array) =>
                entry.id === site.unitId &&
                entry.modulePath === "test/fixtures/modules/failure.mjs",
        ),
    "dependency bytes authenticated",
);

// INTERPRETING.md supplies one virtual module source per Realm. No source
// reads or module evaluation should occur for a source-only import.
const beforeSource = host.sources.length;
run(`
    var sourceObject, repeatedSource, sourceOrder=[];
    import.source('<module source>').then(x=>{sourceObject=x;sourceOrder.push('resolved')});
    Promise.resolve().then(()=>sourceOrder.push('tick'));
    import.source('<module source>').then(x=>repeatedSource=x);
`);
run(`
    if (sourceOrder.join()!=='resolved,tick' || sourceObject!==repeatedSource)
        throw new Error('source settlement or identity');
    const AbstractSource=$262.AbstractModuleSource;
    if (typeof AbstractModuleSource!=='undefined' || !(sourceObject instanceof AbstractSource))
        throw new Error('abstract module source intrinsic');
    if (Object.getPrototypeOf(Object.getPrototypeOf(sourceObject))!==AbstractSource.prototype)
        throw new Error('source prototype');
    if (Object.prototype.toString.call(sourceObject)!=='[object ModuleSource]')
        throw new Error('source tag');
    if (AbstractSource===child.AbstractModuleSource)
        throw new Error('intrinsic leaked across Realms');
    let denied=0;
    try { AbstractSource(); } catch (e) { if(e instanceof TypeError) denied++; }
    try { new AbstractSource(); } catch (e) { if(e instanceof TypeError) denied++; }
    if (denied!==2) throw new Error('abstract source can be constructed');
`);
const sourceRecord = realm.modules.source("<module source>");
check(
    sourceRecord !== null && !sourceRecord.loaded && !sourceRecord.linked,
    "dynamic source import does not load dependencies or link",
);
for (const file of ["source-left", "source-right", "source-star", "source-root"]) {
    let text = "import source x from '<module source>'; export {x};";
    if (file === "source-star") {
        text = "export * from './source-left'; export * from './source-right';";
    } else if (file === "source-root") {
        text = `
            import {x} from './source-star';
            import * as ns from './source-star';
            import source from from '<module source>';
            if(x!==sourceObject || ns.x!==x || from!==x) throw new Error('source aliases');
            let immutable=false;
            try {from=null;} catch (e) {immutable=e instanceof TypeError;}
            if(!immutable) throw new Error('mutable source binding');
            globalThis.sourceRootDone=true;
        `;
    }
    const prepared = prepareModule({ id: file, text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare " + file);
    }
    records.set(prepared.record, file);
    host.registerScript(prepared.record, "test/fixtures/modules/" + file);
    if (file === "source-root") {
        const evaluated = evaluateModuleGraph(session, realm.modules.record(prepared.record));
        check(evaluated.completion.type === "normal", "link source re-exports");
    }
}
run("if(!globalThis.sourceRootDone)throw new Error('source graph did not evaluate');");
check(
    sourceRecord !== null &&
        !sourceRecord.loaded &&
        !sourceRecord.linked &&
        sourceRecord.evaluation.status === "unevaluated" &&
        host.sources.length === beforeSource,
    "source re-exports never evaluate the target or read external files",
);

console.log("Test262 module host passed");
