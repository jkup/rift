import { check } from "./support/check.js";
import { ModuleSourceHost } from "../src/host/module-source-host.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { prepareModule, evaluateModuleGraph } from "../src/module-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { Realm } from "../src/realm.js";
import type { ModuleRequest } from "../src/module-syntax.js";

const realm = new Realm((_line: string) => {}, "script");
const session = createScriptSession({ maxSteps: 1000000, maxCalls: 64 });
const sources = new Map<string, string>();
const referrers: string[] = [];
let reads = 0;
const host = new ModuleSourceHost(
    realm,
    (referrer: string, request: ModuleRequest): string | null => {
        referrers.push(referrer);
        return request.specifier;
    },
    (id: string): string | null => {
        reads++;
        return sources.get(id) ?? null;
    },
);
host.install();
function run(text: string, id = "entry"): void {
    const prepared = prepareBoundedScript({ id, text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare: " + text);
    }
    const result = evaluateScript(session, prepared.record).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
function jobs(): void {
    const drained = drainScriptJobs(session);
    check(!drained.fatal && drained.failures.length === 0, "import jobs");
}
sources.set(
    "counter",
    "globalThis.events.push('body'); export let count=1; export function inc(){count++;}",
);
run(
    "var events=[], ns, ns2; var p=import('counter').then(x=>{ns=x;events.push('then');}); events.push('after'); events.join(',')==='after'",
);
check(reads === 1, "synchronous source load");
jobs();
run("events.join(',')==='after,body,then' && ns.count===1 && Object.getPrototypeOf(ns)===null");
run("import('counter',).then(x=>ns2=x); true");
jobs();
run("ns===ns2 && (ns.inc(),ns2.count===2)");
check(reads === 1, "cached identity and once-only evaluation");

run(
    "var marker={}, caught=false; try{import((()=>{throw marker;})());}catch(e){caught=e===marker;} caught",
);
run(
    "var coercions=0; caught=false; try{import({toString(){coercions++;return 'counter';}},(()=>{throw marker;})());}catch(e){caught=e===marker;} caught && coercions===0",
);
run(
    "var rejected, sync=false; try{import({toString(){throw marker;}}).catch(e=>rejected=e);}catch(e){sync=true;} !sync && rejected===undefined",
);
jobs();
run("rejected===marker");
run(
    "events=[]; import({toString(){events.push('string');return 'counter';}},(events.push('options'),{get with(){events.push('with');return {};}})); events.join(',')==='options,string,with'",
);
jobs();
run(
    "var failures=0; for(const o of [null,0,'',true,Symbol(),1n]){import('counter',o).catch(e=>{if(e instanceof TypeError)failures++;});} true",
);
jobs();
run("failures===6");
run(
    "events=[]; rejected=undefined; import('counter',{with:{get a(){events.push('a');return 0;},get b(){events.push('b');throw marker;}}}).catch(e=>rejected=e); events.join(',')==='a,b'",
);
jobs();
run("rejected===marker");
run(
    "var symbolRead=false; var attrs={}; Object.defineProperty(attrs,'hidden',{get(){throw marker;}}); attrs[Symbol()]={}; import('counter',{with:attrs}); true",
);
jobs();
run("rejected=undefined; import('counter',{with:{unknown:'x'}}).catch(e=>rejected=e); true");
jobs();
run("rejected instanceof TypeError");
run("rejected=undefined; import(Symbol()).catch(e=>rejected=e); true");
jobs();
run("rejected instanceof TypeError");
run("rejected=undefined; import('missing').catch(e=>rejected=e); true");
jobs();
run("rejected instanceof TypeError");
sources.set("throws", "throw globalThis.marker;");
run("rejected=undefined; import('throws').catch(e=>rejected=e); true");
jobs();
run("rejected===marker");
sources.set("invalid", "let duplicate; let duplicate;");
run("rejected=undefined; import('invalid').catch(e=>rejected=e); true");
jobs();
run("rejected instanceof SyntaxError");
sources.set("unlinked", "import {missing} from 'counter';");
run("rejected=undefined; import('unlinked').catch(e=>rejected=e); true");
jobs();
run("rejected instanceof SyntaxError");

sources.set("awaited", "await 0; export const value=9;");
run(
    "var asyncValue=0; (async()=>{asyncValue=(await import(await Promise.resolve('awaited'),await Promise.resolve({}))).value;})(); true",
);
jobs();
run("asyncValue===9");
run(
    "function* loader(){return import(yield 'specifier',yield 'options');} var iterator=loader(); iterator.next().value==='specifier' && iterator.next('counter').value==='options'",
);
run("iterator.next({}).value.then(x=>ns2=x); true");
jobs();
run("ns2===ns");
run(
    "function* cancelled(){try{return import(yield 1);}finally{events.push('close');}} var cancelledIterator=cancelled(); cancelledIterator.next(); cancelledIterator.return(); events[events.length-1]==='close'",
);

sources.set("thenable", "export function then(resolve){resolve(17);}");
run("var thenableValue; import('thenable').then(x=>thenableValue=x); true");
jobs();
run("thenableValue===17");

// Source imports do not follow the target's imports, link or execute it. A
// subsequent evaluation import must still visit the complete graph.
sources.set("source-target", "import 'source-dependency'; events.push('target');");
sources.set("source-importer", "import source x from 'source-target'; events.push('importer');");
run(`
    events=[];
    var sourceError, linkError;
    import.source('source-target').catch(e=>{sourceError=e;events.push('rejected')});
    Promise.resolve().then(()=>events.push('tick'));
    events.length===0
`);
jobs();
run("sourceError instanceof SyntaxError && events.join()==='rejected,tick'");
run("import('source-importer').catch(e=>linkError=e);true");
jobs();
run("linkError instanceof SyntaxError && events.join()==='rejected,tick'");
const sourceTarget = realm.modules.source("source-target");
check(
    sourceTarget !== null && !sourceTarget.loaded && !sourceTarget.linked,
    "source-only target keeps its graph unloaded",
);
sources.set("source-dependency", "events.push('dependency');");
run("import('source-target'); true");
jobs();
run("events.join()==='rejected,tick,dependency,target'");

// Both argument expressions run before coercion. Coercion and attribute errors
// reject the new promise, while abrupt argument evaluation escapes directly.
run(`
    events=[];
    caught=false;
    sourceError=undefined;
    try { import.source('counter', (()=>{throw marker;})()); } catch(e) {caught=e===marker;}
    import.source(
        (events.push('argument'), {toString(){events.push('convert');return 'counter';}}),
        (events.push('options'), {get with(){events.push('attributes');throw marker;}}),
    ).catch(e=>sourceError=e);
    caught && sourceError===undefined && events.join()==='argument,options,convert,attributes'
`);
jobs();
run("sourceError===marker");
run(`
    function* sourceGenerator(){ return import.source(yield 'spec', yield 'opts'); }
    var requestSource=sourceGenerator(), generatorError, awaitedError;
    var firstSource=requestSource.next(), secondSource=requestSource.next('counter');
    requestSource.next({}).value.catch(e=>generatorError=e);
    (async()=>{
        try { await import.source(await Promise.resolve('counter'), await Promise.resolve({})); }
        catch(e){ awaitedError=e; }
    })();
    firstSource.value==='spec' && secondSource.value==='opts'
`);
jobs();
run("generatorError instanceof SyntaxError && awaitedError instanceof SyntaxError");

sources.set(
    "lazy",
    "events.push('lazy body'); export let value=5; export function inc(){value++;}",
);
run(`
    events=[];
    var lazy, lazyAgain, eager;
    import.defer('lazy',).then(x=>{lazy=x;events.push('ready');});
    Promise.resolve().then(()=>events.push('tick')).then(()=>events.push('next'));
    events.length===0
`);
jobs();
run("events.join() === 'tick,ready,next' && lazy[Symbol.toStringTag] === 'Deferred Module'");
run(`
    function* suspended() { return import.defer(yield 'name', yield 'options'); }
    var loading = suspended();
    loading.next();
    loading.next('lazy');
    loading.next({}).value.then(x=>lazyAgain=x);
    true
`);
jobs();
run("lazy===lazyAgain && events.join()==='tick,ready,next'");
run("lazy.value===5 && events.join()==='tick,ready,next,lazy body'");
run("import('lazy').then(x=>eager=x);true");
jobs();
run("eager!==lazy && (eager.inc(), lazy.value===6) && events.length===4");

sources.set("lazy-then", "events.push('then body');export function then(resolve){resolve(19);}");
run("events=[];import.defer('lazy-then').then(x=>lazy=x);true");
jobs();
run("lazy.then===undefined && events.length===0 && ('missing' in lazy)===false");
run("events.join()==='then body' && lazy.then===undefined");
run("Object.getOwnPropertyNames(lazy).length===0");

// Both async dependencies must start before either has to settle. Replacing
// public Promise methods cannot intercept the internal evaluation reactions.
sources.set(
    "slow",
    "events.push('slow');await new Promise(resolve=>globalThis.resumeSlow=resolve);events.push('done');",
);
sources.set("fast", "events.push('fast');await 0;events.push('fast done');");
sources.set("parent", "import 'slow';import 'fast';events.push('parent');export const value=12;");
run(`
    events=[];
    lazy=undefined;
    rejected=undefined;
    var savedAll=Promise.all, savedThen=Promise.prototype.then;
    import.defer('parent').then(x=>{lazy=x;events.push('ready');},e=>rejected=e);
    Promise.all=Promise.prototype.then=function(){throw marker;};
    true
`);
jobs();
run("events.join()==='slow,fast,fast done' && lazy===undefined && rejected===undefined");
run("resumeSlow();true");
jobs();
run(`
    Promise.all=savedAll;
    Promise.prototype.then=savedThen;
    events.join()==='slow,fast,fast done,done,ready' && rejected===undefined
`);
run("lazy.value===12 && events.join()==='slow,fast,fast done,done,ready,parent'");

sources.set("async-throw", "await 0;throw globalThis.marker;");
// A previously rejected top-level await must also reject a later deferred import.
for (let attempt = 0; attempt < 2; attempt++) {
    run("rejected=undefined;import.defer('async-throw').catch(e=>rejected=e);true");
    jobs();
    run("rejected===marker");
}
run("rejected=undefined;import.defer('unlinked').catch(e=>rejected=e);true");
jobs();
run("rejected instanceof SyntaxError");

// SafePerformPromiseAll still resolves its internal promise with a guest array.
sources.set("aggregate", "await 0;");
run(`
    rejected=undefined;
    Object.defineProperty(Array.prototype, 'then', {
        configurable:true,
        get(){ if(this.length===1 && this[0]===undefined) throw marker; }
    });
    import.defer('aggregate').catch(e=>rejected=e);
    true
`);
jobs();
run("delete Array.prototype.then;rejected===marker");

const foreign = new Realm((_line: string) => {}, "script");
realm.globalObject.bootstrapDefine("reader", { value: foreign.globalThisValue });
sources.set("lazy.json", '{"answer":42}');
run("import.defer('lazy.json',{with:{type:'json'}}).then(x=>lazy=x);true");
jobs();
run(
    "var jsonValue=reader.Reflect.get(lazy,'default'); Object.getPrototypeOf(jsonValue)===Object.prototype",
);
run("jsonValue===lazy.default");
run("lazy[Symbol.toStringTag]==='Deferred Module' && lazy.default.answer===42");

sources.set("lazy-error", "throw globalThis.marker;");
run("lazy=undefined;import.defer('lazy-error').then(x=>lazy=x);true");
jobs();
run("caught=false;try{lazy.value;}catch(e){caught=e===marker;}caught");

run(
    "var savedPromise=Promise; Promise=function(){throw marker;}; import('counter').then(x=>ns2=x); Promise=savedPromise; true",
);
jobs();
run("ns===ns2");

run(
    "var dynamic=Function('return import(\"counter\")'); var fromEval=eval('(function(){return import(\"counter\");})'); true",
    "creation-source",
);
const beforeReferrers = referrers.length;
run("dynamic(); fromEval(); (0,eval)('import(\"counter\")'); true", "caller-source");
jobs();
check(
    referrers[beforeReferrers] === "creation-source" &&
        referrers[beforeReferrers + 1] === "creation-source" &&
        referrers[beforeReferrers + 2] === "caller-source",
    "dynamic source referrers",
);

const module = prepareModule(
    { id: "module-root", text: "export const value=(await import('awaited')).value;" },
    realm,
);
if (module.kind !== "ready") {
    throw new Error("prepare importing module");
}
const record = realm.modules.registerSource("module-root", module.record);
check(evaluateModuleGraph(session, record).completion.type === "normal", "module dynamic import");
jobs();
check(
    record.evaluation.status === "evaluated" && record.evaluation.error === null,
    "module import settled",
);
check(referrers[referrers.length - 1] === "module-root", "Module referrer");

let foreignReferrer = "";
new ModuleSourceHost(
    foreign,
    (referrer: string, request: ModuleRequest): string | null => {
        foreignReferrer = referrer;
        return request.specifier;
    },
    (_id: string): string | null => "export const value=23;",
).install();
for (const name of ["Function", "Promise"]) {
    const descriptor = foreign.globalObject.getOwnProperty(name);
    if (descriptor === undefined || descriptor.kind !== "data") {
        throw new Error("missing foreign intrinsic");
    }
    realm.globalObject.bootstrapDefine("Other" + name, { value: descriptor.value });
}
run(
    "var foreignLoad=OtherFunction('return import(\"foreign\")'); var foreignValue=0; var foreignPromise=foreignLoad(); foreignPromise.then(x=>foreignValue=x.value); Object.getPrototypeOf(foreignPromise)===OtherPromise.prototype",
    "foreign-creation",
);
jobs();
run("foreignValue===23");
check(foreignReferrer === "foreign-creation", "foreign constructor retains creating source");

// Fatal engine stops must escape both the call and the job checkpoint; a guest
// rejection handler cannot turn a bounded execution failure into success.
for (const source of ["@decorator class C{}", "while(true){}", "await 0;while(true){}"]) {
    const limitedRealm = new Realm((_line: string) => {}, "script");
    new ModuleSourceHost(
        limitedRealm,
        (_referrer: string, request: ModuleRequest): string | null => request.specifier,
        (_id: string): string | null => source,
    ).install();
    const limitedSession = createScriptSession({ maxSteps: 1000, maxCalls: 64 });
    const limitedRecord = prepareBoundedScript(
        { id: "fatal", text: "var caught=false;import('fatal').catch(()=>caught=true);" },
        limitedRealm,
    );
    if (limitedRecord.kind !== "ready") {
        throw new Error("prepare fatal import");
    }
    const result = evaluateScript(limitedSession, limitedRecord.record).completion;
    if (source.startsWith("@")) {
        check(
            result.type === "throw" && result.origin.kind === "unsupported-operation",
            "source capability escapes import",
        );
    } else {
        check(result.type === "normal", "fatal body waits for job");
        const drained = drainScriptJobs(limitedSession);
        check(drained.fatal, "fatal module body escapes checkpoint");
    }
    const caught = limitedRealm.globalObject.getOwnProperty("caught");
    check(
        caught?.kind === "data" && caught.value.kind === "boolean" && !caught.value.value,
        "fatal import is not catchable",
    );
}

for (const source of [
    "import()",
    "import(...[])",
    "import('x',{},0)",
    "import?.('x')",
    "new import('x')",
    "new import('x').x",
    "impo\\u0072t('x')",
    "import('x')=0",
    "import.defer",
    "import.defer()",
    "import.defer(...[])",
    "import.defer('x',{},0)",
    "import.de\\u0066er('x')",
    "new import.defer('x')",
    "import.defer('x')=0",
]) {
    check(
        prepareBoundedScript({ id: "invalid", text: source }, realm).kind !== "ready",
        "invalid import call: " + source,
    );
}
for (const source of [
    "import('x',)",
    "import('x',{},)",
    "new (import('x'))",
    "import('x')`tag`",
    "import('x')()",
    "import('x')?.then",
    "import.defer('x',{},)",
    "new (import.defer('x'))",
]) {
    check(
        prepareBoundedScript({ id: "valid", text: source }, realm).kind === "ready",
        "valid import call: " + source,
    );
}
console.log("Dynamic imports passed");
