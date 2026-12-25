import { check } from "./support/check.js";
import { prepareModule, evaluateModuleGraph } from "../src/module-record.js";
import type { ModuleLinkRecord } from "../src/module-link-record.js";
import { prepareBoundedScript } from "../src/script-record.js";
import {
    createScriptSession,
    evaluateScript,
    drainScriptJobs,
    type ScriptSession,
} from "../src/script-execution.js";
import { Realm } from "../src/realm.js";
import { sameValue, type Value, type ValueCompletion } from "../src/runtime.js";

class Graph {
    readonly realm = new Realm((_line: string) => {}, "script");
    readonly session = createScriptSession({ maxSteps: 1000000, maxCalls: 64 });
    readonly modules: ModuleLinkRecord[] = [];
    constructor(sources: string[]) {
        this.realm.modules.supportedAttributes.add("type");
        this.expose("out", { kind: "string", value: "" });
        for (let index = 0; index < sources.length; index++) {
            const prepared = prepareModule({ id: "m" + index, text: sources[index] }, this.realm);
            if (prepared.kind !== "ready") {
                throw new Error("prepare graph module");
            }
            const module = this.realm.modules.record(prepared.record);
            check(this.realm.modules.record(prepared.record) === module, "registry identity");
            this.modules.push(module);
        }
        for (const module of this.modules) {
            for (let index = 0; index < module.syntax.requests.length; index++) {
                module.connect(
                    index,
                    this.modules[Number(module.syntax.requests[index].specifier)],
                );
            }
        }
    }
    expose(name: string, value: Value): void {
        this.realm.globalObject.bootstrapDefine(name, {
            value,
            writable: true,
            configurable: true,
        });
    }
    run(text: string, session: ScriptSession = this.session): ValueCompletion {
        const prepared = prepareBoundedScript({ id: "observer", text }, this.realm);
        if (prepared.kind !== "ready") {
            throw new Error("prepare observer");
        }
        return evaluateScript(session, prepared.record).completion;
    }
    passes(text: string): void {
        const result = this.run(text);
        check(
            result.type === "normal" && result.value.kind === "boolean" && result.value.value,
            text,
        );
    }
    out(expected: string): void {
        const result = this.run("out");
        check(
            result.type === "normal" &&
                result.value.kind === "string" &&
                result.value.value === expected,
            "expected out: " + expected,
        );
    }
    evaluate(index = 0): Value {
        const result = evaluateModuleGraph(this.session, this.modules[index]).completion;
        if (result.type !== "normal" || result.value.kind !== "object") {
            throw new Error("module evaluation promise");
        }
        this.expose("evaluation", result.value);
        check(this.session.inspect().active === null, "entry restoration");
        return result.value;
    }
    observe(): void {
        this.run(
            "evaluation.then(v=>{out+=v===undefined?':ok':':wrong';},e=>{globalThis.error=e;out+=':error';});",
        );
    }
    drain(session: ScriptSession = this.session): void {
        const jobs = drainScriptJobs(session);
        check(!jobs.fatal && jobs.failures.length === 0, "drain");
        check(
            session.inspect().active === null && session.inspect().depth === 0,
            "job restoration",
        );
    }
}

const cases: { sources: string[]; before: string; after: string }[] = [
    {
        sources: [
            "import '1'; import '2'; out+='A';",
            "import '3'; out+='B';",
            "import '3'; out+='C';",
            "out+='D';",
        ],
        before: "DBCA",
        after: "DBCA:ok",
    },
    {
        sources: [
            "import {b} from '1'; export function a(){return 7;} out+='A'+b;",
            "import {a} from '0'; export const b=a(); out+='B';",
        ],
        before: "BA7",
        after: "BA7:ok",
    },
    {
        sources: [
            "import {x} from '1'; out+='A'+x;",
            "out+='b'; export const x=await 7; out+='B';",
        ],
        before: "b",
        after: "bBA7:ok",
    },
    {
        sources: [
            "import '1'; import '2'; out+='A';",
            "out+='b'; await 0; out+='B';",
            "out+='c'; await 0; out+='C';",
        ],
        before: "bc",
        after: "bcBCA:ok",
    },
    {
        sources: [
            "import '1'; import '2'; out+='A';",
            "import '3'; out+='B'; Promise.resolve().then(()=>out+='b');",
            "import '3'; out+='C'; Promise.resolve().then(()=>out+='c');",
            "out+='d'; await 0; out+='D';",
        ],
        before: "d",
        after: "dDBCAbc:ok",
    },
    {
        sources: [
            "import '1'; import '2'; out+='a'; await 0; out+='A';",
            "import '3'; out+='b'; await 0; out+='B';",
            "import '3'; import '4'; out+='c'; await 0; out+='C';",
            "import '0'; out+='d'; await 0; out+='D';",
            "out+='e'; await 0; out+='E';",
        ],
        before: "de",
        after: "deDEbcBCaA:ok",
    },
    {
        sources: [
            "import '1' with {type:'a'}; import '1' with {type:'b'}; out+='A';",
            "out+='b'; await 0; out+='B';",
        ],
        before: "b",
        after: "bBA:ok",
    },
    {
        sources: ["import '1'; out+='wrong';", "import '2'; out+='B'; throw 7;", "out+='C';"],
        before: "CB",
        after: "CB:error",
    },
    {
        sources: [
            "import {x} from '1'; export let y=1; out+=x;",
            "import {y} from '0'; export const x=y;",
        ],
        before: "",
        after: ":error",
    },
    {
        sources: ["import '1'; out+='wrong';", "out+='b'; await 0; throw undefined;"],
        before: "b",
        after: "b:error",
    },
    {
        sources: [
            "import '1'; import '2'; out+='wrong';",
            "out+='b'; await 0; out+='B';",
            "out+='C'; throw 8;",
        ],
        before: "bC",
        after: "bCB:error",
    },
];
for (const test of cases) {
    const graph = new Graph(test.sources);
    const promise = graph.evaluate();
    graph.out(test.before);
    check(sameValue(promise, graph.evaluate()), "in-flight promise identity");
    graph.observe();
    graph.drain();
    graph.out(test.after);
    check(sameValue(promise, graph.evaluate()), "completed promise identity");
    graph.drain();
    graph.out(test.after);
}

const lazy = new Graph([
    "import defer * as ns from '1'; import {alias} from '2'; globalThis.lazy=ns; globalThis.alias=alias; out+='A';",
    "out+='B'; export let value=1; export function next(){value++;} export const then=42;",
    "import defer * as ns from '1'; export {ns as alias};",
]);
lazy.evaluate();
lazy.passes("lazy===alias && lazy.then===undefined && !('then' in lazy)");
lazy.passes("Object.prototype.toString.call(lazy)==='[object Deferred Module]'");
lazy.passes("!Reflect.set(lazy,'value',10) && Reflect.deleteProperty(lazy,'then')");
lazy.out("A");
lazy.passes("!('absent' in lazy)");
lazy.out("AB");
lazy.passes("lazy.value===1 && (alias.next(), lazy.value===2)");
lazy.passes("Object.getOwnPropertyNames(lazy).join()==='next,value'");
lazy.evaluate(1);
lazy.out("AB");

const eagerAndLazy = new Graph([
    "import defer * as lazy from '1'; import * as eager from '1'; out+=lazy===eager?'wrong':'A';",
    "out+='B';",
]);
eagerAndLazy.evaluate();
eagerAndLazy.out("BA");

const deferredAsync = new Graph([
    "import defer * as ns from '1'; out+='A'; globalThis.ns=ns;",
    "import {answer} from '2'; out+='B'; export const value=answer;",
    "out+='c'; await 0; out+='C'; export const answer=42;",
]);
deferredAsync.evaluate();
deferredAsync.out("c");
deferredAsync.drain();
deferredAsync.out("cCA");
deferredAsync.passes("ns.value===42");
deferredAsync.out("cCAB");

const lazyFailure = new Graph([
    "import defer * as ns from '1'; globalThis.ns=ns;",
    "out+='once'; globalThis.marker={}; throw marker;",
]);
lazyFailure.evaluate();
lazyFailure.passes("try { Reflect.ownKeys(ns); } catch (e) { e===marker; }");
lazyFailure.passes("try { ns.missing; } catch (e) { e===marker; }");
lazyFailure.out("once");

const deferredError = new Graph([
    "import defer * as ns from '1'; import defer * as parent from '2'; globalThis.ns=ns; globalThis.parent=parent;",
    "\n\n\n\nthrow 47;",
    "import '1'; out+='wrong';",
]);
deferredError.evaluate();
for (const access of ["ns.x", "ns.x", "parent.x"]) {
    const result = deferredError.run(access);
    const source = deferredError.session.inspect().lastAbrupt;
    check(
        result.type === "throw" && result.value.kind === "number" && result.value.value === 47,
        "deferred error on " + access,
    );
    check(
        source?.record === deferredError.modules[1].record &&
            source.unitId === "m1" &&
            source.loc.line === 5 &&
            source.loc.column === 1,
        "deferred error source on " + access,
    );
}
deferredError.out("");

const deferredStop = new Graph([
    "import defer * as ns from '1'; globalThis.ns=ns;",
    "\n\nwhile(true){}",
]);
deferredStop.evaluate();
const budget = createScriptSession({ maxSteps: 1000, maxCalls: 64 });
const fatal = deferredStop.run("ns.x", budget);
check(fatal.type === "throw" && fatal.origin.kind === "resource-limit", "deferred fatal stop");
check(deferredStop.run("ns.x") === fatal, "retained deferred fatal evaluation");
const fatalSource = deferredStop.session.inspect().lastAbrupt;
check(fatalSource?.unitId === "m1" && fatalSource.loc.line === 3, "deferred fatal source");

const cachedError = new Graph(["import '1'; out+='wrong';", "globalThis.marker={};throw marker;"]);
cachedError.evaluate();
cachedError.observe();
cachedError.drain();
cachedError.passes("error===marker");
cachedError.evaluate(1);
cachedError.run("evaluation.catch(e=>{out+=e===marker;});");
cachedError.drain();
cachedError.out(":errortrue");

const cyclicPromise = new Graph([
    "import '1'; out+='A';",
    "import '0'; out+='b'; await 0; out+='B';",
]);
const first = cyclicPromise.evaluate();
check(sameValue(first, cyclicPromise.evaluate(1)), "cycle root promise identity");
cyclicPromise.observe();
cyclicPromise.drain();
cyclicPromise.out("bBA:ok");

const crossSession = new Graph([
    "import '1'; out+='A';",
    "out+='b'; await new Promise(r=>{globalThis.resume=r;}); out+='B';",
]);
crossSession.evaluate();
crossSession.observe();
crossSession.drain();
crossSession.out("b");
const otherSession = createScriptSession();
check(crossSession.run("resume();", otherSession).type === "normal", "foreign session resolver");
crossSession.drain(otherSession);
crossSession.out("bBA:ok");

const moduleError = new Graph([
    "import '1'; out+='wrong';",
    "await 0; throw new TypeError('module');",
]);
moduleError.evaluate();
moduleError.observe();
moduleError.drain();
moduleError.passes("error instanceof TypeError && error.message==='module'");

const stop = new Graph(["import '1'; out+='wrong';", "while(true){}"]);
const limited = createScriptSession({ maxSteps: 1000, maxCalls: 64 });
const stopped = evaluateModuleGraph(limited, stop.modules[0]).completion;
check(stopped.type === "throw" && stopped.origin.kind === "resource-limit", "graph fatal stop");
const repeated = evaluateModuleGraph(limited, stop.modules[0]).completion;
check(repeated === stopped, "retained fatal evaluation");
check(limited.inspect().active === null, "fatal frame restoration");
console.log("Module evaluation passed");
