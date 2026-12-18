import { SyntheticModuleRecord } from "../src/synthetic-module.js";
import { prepareModule, evaluateModuleBody } from "../src/module-record.js";
import { ModuleLinkRecord } from "../src/module-link-record.js";
import { linkModuleGraph } from "../src/module-linker.js";
import { resolveModuleExport, moduleExportedNames } from "../src/module-export-resolution.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { Realm } from "../src/realm.js";
import {
    normal,
    resourceFailure,
    type Value,
    type ValueCompletion,
    type OperationContext,
} from "../src/runtime.js";
import type { Location } from "../src/syntax.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
const realm = new Realm((_line: string) => {}, "script");
const session = createScriptSession({ maxSteps: 1000000, maxCalls: 64 });
const loc: Location = { line: 1, column: 1 };
let steps = 0;
let limit = 1000000;
const context: OperationContext = {
    realm,
    call: (_callee: Value, _receiver: Value, _args: Value[], _loc: Location): ValueCompletion => {
        throw new Error("unexpected linking call");
    },
    tick: (site: Location): ValueCompletion => {
        steps++;
        return steps > limit
            ? resourceFailure("steps", steps, limit, "module linking", site)
            : normal();
    },
};
function prepare(text: string, owner: Realm = realm): ModuleLinkRecord {
    const prepared = prepareModule({ id: "same-source-id", text }, owner);
    if (prepared.kind !== "ready") {
        throw new Error("prepare module: " + text);
    }
    return new ModuleLinkRecord(prepared.record);
}
function graph(sources: string[]): ModuleLinkRecord[] {
    const modules = sources.map((text) => prepare(text));
    for (const module of modules) {
        for (let request = 0; request < module.syntax.requests.length; request++) {
            module.connect(request, modules[Number(module.syntax.requests[request].specifier)]);
        }
    }
    return modules;
}
function link(module: ModuleLinkRecord): void {
    check(linkModuleGraph(module, context, loc).type === "normal", "link");
}
function evaluate(module: ModuleLinkRecord): void {
    const record = module.record;
    if (record instanceof SyntheticModuleRecord) {
        throw new Error("source body required");
    }
    check(evaluateModuleBody(session, record).completion.type === "normal", "body");
}
function expose(name: string, module: ModuleLinkRecord): void {
    if (module.namespace === null) {
        throw new Error("namespace unavailable");
    }
    realm.globalObject.bootstrapDefine(name, {
        value: { kind: "object", object: module.namespace },
        writable: true,
        configurable: true,
    });
}
function passes(text: string): void {
    const prepared = prepareBoundedScript({ id: "observer", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare observer");
    }
    const result = evaluateScript(session, prepared.record).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
function syntaxError(module: ModuleLinkRecord): void {
    const result = linkModuleGraph(module, context, loc);
    check(result.type === "throw" && result.diagnostic.name === "SyntaxError", "link SyntaxError");
    check(!module.linked, "failed root remains unlinked");
}

const live = graph([
    "import {x, inc} from '1'; export {x as alias}; export function read(){return x;} export function update(){inc();} export function bad(){x=2;}",
    "export let x=4; export function inc(){x++;} export default 9;",
]);
link(live[0]);
expose("ns", live[0]);
passes("(()=>{try{ns.alias;return false;}catch(e){return e instanceof ReferenceError;}})()");
evaluate(live[1]);
evaluate(live[0]);
passes(
    "ns.alias===4 && ns.read()===4 && (ns.update(),ns.alias===5) && (()=>{try{ns.bad();return false;}catch(e){return e instanceof TypeError && ns.alias===5;}})()",
);
const namespace = live[0].namespace;
const read = live[0].record.moduleEnvironment().getBindingValue("read", context, loc);
link(live[0]);
check(namespace === live[0].namespace, "namespace identity");
const readAgain = live[0].record.moduleEnvironment().getBindingValue("read", context, loc);
check(
    read.type === "normal" &&
        read.value.kind === "object" &&
        readAgain.type === "normal" &&
        readAgain.value.kind === "object" &&
        read.value.object === readAgain.value.object,
    "hoisted identity after relink",
);

const diamond = graph([
    "export * from '1'; export * from '2';",
    "import {x as y} from '3'; export {y as same}; export * as space from '3';",
    "export {x as same} from '3'; import * as ns from '3'; export {ns as space};",
    "export let x=10; export default 20;",
]);
link(diamond[0]);
evaluate(diamond[3]);
expose("diamond", diamond[0]);
expose("leaf", diamond[3]);
passes(
    "Reflect.ownKeys(diamond).length===3 && diamond.same===10 && diamond.space===leaf && !('default' in diamond)",
);

const ambiguity = graph([
    "export * from '1'; export * from '2'; export const own=9;",
    "export const x=1; export const y=2; export default 3;",
    "export const x=1; export const z=4;",
]);
link(ambiguity[0]);
evaluate(ambiguity[1]);
evaluate(ambiguity[2]);
evaluate(ambiguity[0]);
expose("ambiguous", ambiguity[0]);
passes(
    "Object.keys(ambiguous).join(',')==='own,y,z' && !('x' in ambiguous) && !('default' in ambiguous)",
);
const named = prepare("import {x} from 'ambiguous';");
named.connect(0, ambiguity[0]);
syntaxError(named);
const shadow = prepare("export * from 'ambiguous'; export const x=8;");
shadow.connect(0, ambiguity[0]);
link(shadow);
evaluate(shadow);
expose("shadow", shadow);
passes("shadow.x===8 && shadow.y===2 && shadow.z===4");

const cycles = graph([
    "export * as other from '1'; export function f(){return 7;} export * from '1';",
    "export * as back from '0'; export function g(){return 8;} export * from '0';",
]);
link(cycles[0]);
expose("cycle", cycles[0]);
passes("cycle.other.back===cycle && cycle.back===cycle && cycle.f()===7 && cycle.g()===8");
const names = moduleExportedNames(cycles[0], context, loc);
check(names.type === "normal" && names.names.length === 4, "cyclic exported names");
const absent = resolveModuleExport(cycles[0], "missing", context, loc);
check(absent.type === "normal" && absent.resolution === null, "cyclic missing export");

const hoisted = graph([
    "import {b} from '1'; export function a(){return 7;} export let x=3; export function read(){return b;}",
    "import {a,x} from '0'; export const b=a(); export function early(){return x;}",
]);
link(hoisted[0]);
expose("early", hoisted[1]);
passes("(()=>{try{early.early();return false;}catch(e){return e instanceof ReferenceError;}})()");
evaluate(hoisted[1]);
evaluate(hoisted[0]);
expose("hoisted", hoisted[0]);
passes("hoisted.read()===7 && early.early()===3");

const self = graph(["import {x as y} from '0'; export let x=3; export function read(){return y;}"]);
link(self[0]);
evaluate(self[0]);
expose("self", self[0]);
passes("self.read()===3");
for (const sources of [
    ["export {missing} from '1';", "export const found=1;"],
    ["import missing from '1';", "export * from '2';", "export default 1;"],
    ["export {x} from '1';", "export {x} from '0';"],
    ["export * from '1'; export {x} from '2';", "export const x=1;", "export const y=2;"],
]) {
    syntaxError(graph(sources)[0]);
}
const failedParent = graph(["import {missing} from '1';", "export function stable(){return 1;}"]);
syntaxError(failedParent[0]);
check(failedParent[1].linked, "completed dependency survives parent failure");
const retainedNamespace = failedParent[1].namespace;
syntaxError(failedParent[0]);
check(failedParent[1].namespace === retainedNamespace, "dependency survives repeated failure");
const failedCycle = graph([
    "import {missing} from '1';",
    "import '0'; export function stable(){return 1;}",
]);
syntaxError(failedCycle[0]);
check(!failedCycle[1].linked, "failed component remains unlinked together");
const componentBoundary = graph([
    "export * from '1'; export * from '2';",
    "export * from '3';",
    "export * from '1'; export const second=2;",
    "export * from '1'; export const first=1;",
]);
link(componentBoundary[0]);
evaluate(componentBoundary[3]);
evaluate(componentBoundary[2]);
expose("components", componentBoundary[0]);
passes("components.first===1 && components.second===2");
const arbitraryNames = graph([
    "export {'💡' as '', '0' as '10'} from '1';",
    "const value=3; export {value as '💡', value as '0'};",
]);
link(arbitraryNames[0]);
evaluate(arbitraryNames[1]);
expose("names", arbitraryNames[0]);
passes("Object.keys(names).join(',')===',10' && names['']===3 && names['10']===3");

const deepSources: string[] = [];
for (let index = 0; index < 1200; index++) {
    deepSources.push("export * from '" + (index + 1) + "';");
}
deepSources.push("export const x=1;");
const deep = graph(deepSources);
const resolved = resolveModuleExport(deep[0], "x", context, loc);
check(
    resolved.type === "normal" &&
        resolved.resolution !== null &&
        resolved.resolution !== "ambiguous" &&
        resolved.resolution.module === deep[1200] &&
        resolved.resolution.name === "x",
    "deep iterative resolution",
);
const deepNames = moduleExportedNames(deep[0], context, loc);
check(
    deepNames.type === "normal" && deepNames.names.length === 1 && deepNames.names[0] === "x",
    "deep iterative names",
);
limit = steps + 5;
const resolutionStop = resolveModuleExport(deep[0], "x", context, loc);
check(
    resolutionStop.type === "throw" && resolutionStop.origin.kind === "resource-limit",
    "resolution budget",
);
limit = 1000000;

const budgetSources = [
    "import {f} from '1'; export {f}; export * as ns from '1';",
    "export function f(){}",
];
steps = 0;
link(graph(budgetSources)[0]);
const total = steps;
for (let prefix = 0; prefix < total; prefix++) {
    const modules = graph(budgetSources);
    steps = 0;
    limit = prefix;
    const stopped = linkModuleGraph(modules[0], context, loc);
    check(
        stopped.type === "throw" &&
            stopped.origin.kind === "resource-limit" &&
            steps === prefix + 1,
        "link budget prefix",
    );
    check(!modules[0].linked, "interrupted root");
    steps = 0;
    limit = 1000000;
    const retried = linkModuleGraph(modules[0], context, loc);
    check(
        modules[0].linkFailure !== null ? retried === stopped : retried.type === "normal",
        "interrupted link retry",
    );
}
const foreign = prepare("export const x=1;", new Realm((_line: string) => {}, "script"));
const neighbor = prepare("import 'foreign';");
let denied = false;
try {
    neighbor.connect(0, foreign);
} catch (error) {
    denied = error instanceof Error && error.message === "foreign module dependency";
}
check(denied, "foreign dependency denied");
console.log("Module linking passed");
