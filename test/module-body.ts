import { prepareModule, evaluateModuleBody } from "../src/module-record.js";
import { prepareBoundedScript } from "../src/script-record.js";
import {
    createScriptSession,
    evaluateScript,
    drainScriptJobs,
    type ScriptSession,
} from "../src/script-execution.js";
import { Realm } from "../src/realm.js";
import { normal, type OperationContext, type Value, type ValueCompletion } from "../src/runtime.js";
import type { Location } from "../src/syntax.js";

function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
const realm = new Realm((_line: string) => {}, "script");
const session = createScriptSession({ maxSteps: 1000000, maxCalls: 64 });
const loc: Location = { line: 1, column: 1 };
const context: OperationContext = {
    realm,
    call: (_callee: Value, _receiver: Value, _args: Value[], _loc: Location): ValueCompletion => {
        throw new Error("unexpected setup call");
    },
    tick: (_loc: Location): ValueCompletion => normal(),
};
function ready(text: string) {
    const prepared = prepareModule({ id: "module", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare module: " + text);
    }
    check(prepared.record.allocateModuleEnvironment(context).type === "normal", "allocation");
    return prepared.record;
}
function run(text: string, owner: ScriptSession = session): ValueCompletion {
    const prepared = prepareBoundedScript({ id: "observer", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare observer: " + text);
    }
    return evaluateScript(owner, prepared.record).completion;
}
function passes(text: string): void {
    const result = run(text);
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
function expose(name: string, value: Value): void {
    realm.globalObject.bootstrapDefine(name, { value, writable: true, configurable: true });
}
function drain(): void {
    const result = drainScriptJobs(session);
    check(result.failures.length === 0 && !result.fatal, "jobs");
    check(session.inspect().active === null && session.inspect().depth === 0, "restored frame");
}
run("var out='';");
const exporter = ready(
    "export let count=4; export function inc(){return ++count;} export var hidden=8; export const receiver=this; export class C{}; 42;",
);
const importer = ready(
    "import {count,inc} from 'dep'; export const initial=count; export function read(){return count;} export function update(){return inc();}",
);
const importing = importer.moduleEnvironment();
importing.createImportBinding("count", exporter.moduleEnvironment(), "count", context, loc);
importing.createImportBinding("inc", exporter.moduleEnvironment(), "inc", context, loc);
const sync = evaluateModuleBody(session, exporter).completion;
check(sync.type === "normal" && sync.value.kind === "undefined", "empty module completion");
check(evaluateModuleBody(session, importer).completion.type === "normal", "importer body");
for (const name of ["initial", "read", "update"]) {
    const result = importing.getBindingValue(name, context, loc);
    if (result.type !== "normal") {
        throw new Error("importer binding");
    }
    expose(name, result.value);
}
passes(
    "initial===4 && read()===4 && update()===5 && read()===5 && !('hidden' in globalThis) && typeof count==='undefined'",
);
const receiver = exporter.moduleEnvironment().getBindingValue("receiver", context, loc);
check(receiver.type === "normal" && receiver.value.kind === "undefined", "module this");
const lexicalThis = ready(
    "{out+=this===undefined; out+=eval('this')===undefined; out+=(()=>this)()===undefined;} try{eval('new.target');out+='wrong';}catch(e){out+=e instanceof SyntaxError;} const obj={'*default*':function(){}};out+=obj['*default*'].name==='*default*';",
);
check(
    evaluateModuleBody(session, lexicalThis).completion.type === "normal",
    "module eval and this",
);
passes("out==='truetruetruetruetrue'");
for (const source of [
    "export default class {}",
    "export default (function(){});",
    "export default ()=>{};",
    "export default (async function(){});",
    "export default class { static nameSeen=this.name; }",
]) {
    const record = ready(source);
    check(evaluateModuleBody(session, record).completion.type === "normal", source);
    const value = record.moduleEnvironment().getBindingValue("*default*", context, loc);
    if (value.type !== "normal") {
        throw new Error("default value");
    }
    expose("defaultValue", value.value);
    passes(
        "defaultValue.name==='default' && (!('nameSeen' in defaultValue) || defaultValue.nameSeen==='default')",
    );
}
const cases: { source: string; before: string; after: string }[] = [
    { source: "out+='a'; export let value=await 7; out+=value;", before: "a", after: "a7:ok" },
    {
        source: "export default await (async()=>9)(); out+=this===undefined;",
        before: "",
        after: "true:ok",
    },
    { source: "await 0; export default ()=>{}; out+='b';", before: "", after: "b:ok" },
    { source: "export const [x,y]=await [1,2]; out+=x+y;", before: "", after: "3:ok" },
    { source: "for await(const x of [1,2]){out+=x;} out+='e';", before: "", after: "12e:ok" },
    {
        source: "try{await Promise.reject(6);}catch(e){out+=e;}finally{out+='f';}",
        before: "",
        after: "6f:ok",
    },
    { source: "out+='a'; throw 7; await 0;", before: "a", after: "a:7" },
    { source: "await 0; throw 8;", before: "", after: ":8" },
    {
        source: "await 0; out+=this===undefined; out+=eval('this')===undefined; out+=(()=>this)()===undefined;",
        before: "",
        after: "truetruetrue:ok",
    },
    {
        source: "using x = {[Symbol.dispose](){out+='d';}}; out+='b'; await 0; out+='e';",
        before: "b",
        after: "bed:ok",
    },
    {
        source: "await using x = {[Symbol.asyncDispose](){out+='d';return Promise.resolve();}}; out+='b';",
        before: "bd",
        after: "bd:ok",
    },
];
for (const test of cases) {
    run("out='';");
    const record = ready(test.source);
    check(record.inspectModule()!.hasTopLevelAwait, "TLA metadata");
    const result = evaluateModuleBody(session, record).completion;
    if (result.type !== "normal" || result.value.kind !== "object") {
        throw new Error("async body: " + test.source);
    }
    expose("modulePromise", result.value);
    passes("out==='" + test.before + "'");
    passes("modulePromise instanceof Promise");
    run("modulePromise.then(v=>{out+=v===undefined?':ok':':wrong';},e=>{out+=':'+e;});");
    drain();
    passes("out==='" + test.after + "'");
    check(session.inspect().active === null, "async entry restored");
}
run("out='';");
const resources = ready("using x = {[Symbol.dispose](){out+='d';}}; out+='b';");
check(evaluateModuleBody(session, resources).completion.type === "normal", "sync resources");
passes("out==='bd'");
const thrown = ready("using x = {[Symbol.dispose](){out+='d';}}; throw 13;");
const error = evaluateModuleBody(session, thrown).completion;
check(
    error.type === "throw" && error.value.kind === "number" && error.value.value === 13,
    "sync throw",
);
passes("out==='bdd'");
const limited = createScriptSession({ maxSteps: 30, maxCalls: 64 });
const stopped = evaluateModuleBody(limited, ready("while(true){} await 0;")).completion;
check(stopped.type === "throw" && stopped.origin.kind === "resource-limit", "async fatal stop");
check(limited.inspect().active === null, "fatal restoration");
const resumedLimit = createScriptSession({ maxSteps: 40, maxCalls: 64 });
const pendingStop = evaluateModuleBody(resumedLimit, ready("await 0; while(true){}")).completion;
check(pendingStop.type === "normal", "body suspended before fatal stop");
const fatalJobs = drainScriptJobs(resumedLimit);
check(
    fatalJobs.fatal &&
        fatalJobs.failures.length === 1 &&
        fatalJobs.failures[0].completion.origin.kind === "resource-limit",
    "resumed fatal stop",
);
check(resumedLimit.inspect().active === null, "resumed fatal restoration");
const strict = evaluateModuleBody(session, ready("undeclaredModuleAssignment=1;")).completion;
check(strict.type === "throw" && strict.diagnostic.name === "ReferenceError", "strict module body");
const invalid = prepareBoundedScript({ id: "script", text: "42;" }, realm);
check(invalid.kind === "ready", "script preparation");
if (invalid.kind === "ready") {
    let rejected = false;
    try {
        evaluateModuleBody(session, invalid.record);
    } catch (error) {
        rejected = error instanceof Error && error.message === "Module record required";
    }
    check(rejected, "Script cannot enter module evaluator");
}
console.log("Module bodies passed");
