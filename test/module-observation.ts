import { Realm } from "../src/realm.js";
import { prepareModule } from "../src/module-record.js";
import { ModuleLinkRecord } from "../src/module-link-record.js";
import { createScriptSession, drainScriptJobs } from "../src/script-execution.js";
import { evaluateModuleObserved, inspectModuleEvaluation } from "../src/script-throw-inspection.js";
import type { ObservedScriptEvaluation } from "../src/script-execution-types.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}

class Graph {
    readonly realm = new Realm((_line: string) => {}, "script");
    readonly session = createScriptSession({ maxSteps: 100000, maxCalls: 64 });
    readonly modules: ModuleLinkRecord[] = [];
    constructor(sources: string[], registered = true) {
        for (let index = 0; index < sources.length; index++) {
            const prepared = prepareModule({ id: "m" + index, text: sources[index] }, this.realm);
            if (prepared.kind !== "ready") {
                throw new Error("module preparation");
            }
            this.modules.push(
                registered
                    ? this.realm.modules.record(prepared.record)
                    : new ModuleLinkRecord(prepared.record),
            );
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
    start(): ObservedScriptEvaluation {
        return evaluateModuleObserved(this.session, this.modules[0]);
    }
    finish(): ObservedScriptEvaluation | null {
        const drained = drainScriptJobs(this.session);
        check(!drained.fatal && drained.failures.length === 0, "clean checkpoint");
        return inspectModuleEvaluation(this.session, this.modules[0]);
    }
}

function failure(observed: ObservedScriptEvaluation | null, name: string, id: string): void {
    check(observed !== null, "settled evaluation");
    if (observed === null) {
        return;
    }
    check(observed.evaluation.completion.type === "throw", "throw completion");
    check(observed.source?.unitId === id, "original source " + id);
    check(
        observed.inspection?.kind === "available" && observed.inspection.name === name,
        "constructor " + name,
    );
}

for (const asynchronous of [false, true]) {
    const graph = new Graph([
        "import '1'; globalThis.unreachable = true;",
        (asynchronous ? "await 0;\n" : "\n") + "throw new TypeError('original');",
    ]);
    check(graph.start().evaluation.completion.type === "normal", "evaluation promise");
    const initial = inspectModuleEvaluation(graph.session, graph.modules[0]);
    if (asynchronous) {
        check(initial === null, "pending top-level await");
    } else {
        failure(initial, "TypeError", "m1");
    }
    const observed = graph.finish();
    failure(observed, "TypeError", "m1");
    check(observed?.source?.loc.line === 2, "original line");
    check(graph.realm.globalObject.getOwnProperty("unreachable") === undefined, "parent withheld");
    const fresh = createScriptSession({ maxSteps: 100000, maxCalls: 64 });
    failure(inspectModuleEvaluation(fresh, graph.modules[0]), "TypeError", "m1");
    check(
        graph.session.inspect().active === null && fresh.inspect().active === null,
        "idle sessions",
    );
}

for (const asynchronous of [false, true]) {
    const direct = new Graph(
        ["import '1';", (asynchronous ? "await 0;" : "") + "throw new URIError();"],
        false,
    );
    direct.start();
    failure(direct.finish(), "URIError", "m1");
}

const earlyAsyncFailure = new Graph([
    "import '1'; import '2'; globalThis.parentRan = true;",
    "throw new RangeError('early'); await 0;",
    "globalThis.siblingRan = true;",
]);
earlyAsyncFailure.start();
check(earlyAsyncFailure.modules[0].evaluation.error === null, "async rejection awaits its job");
check(
    earlyAsyncFailure.realm.globalObject.getOwnProperty("siblingRan") !== undefined,
    "sibling ran",
);
failure(earlyAsyncFailure.finish(), "RangeError", "m1");

const cycle = new Graph([
    "import '1'; await 0;",
    "import '0';\nthrow new ReferenceError('cycle');",
]);
cycle.start();
failure(cycle.finish(), "ReferenceError", "m1");

const linking = new Graph(["import {missing} from '1';", "export const value = 1;"]);
const linkFailure = linking.start();
check(linkFailure.evaluation.phase === "instantiation", "resolution phase");
failure(linkFailure, "SyntaxError", "m0");
check(
    inspectModuleEvaluation(linking.session, linking.modules[0]) === null,
    "no evaluation after link failure",
);

const pending = new Graph(["await new Promise(() => {});"]);
pending.start();
check(pending.finish() === null, "empty queue does not fulfill a pending module");

const caught = new Graph(["try { await Promise.reject(1); } catch {} globalThis.runs = 1;"]);
caught.start();
check(caught.finish()?.evaluation.completion.type === "normal", "caught rejection");
caught.realm.globalObject.bootstrapDefine("runs", {
    value: { kind: "number", value: 2 },
    writable: true,
});
check(
    inspectModuleEvaluation(caught.session, caught.modules[0])?.evaluation.completion.type ===
        "normal",
    "repeat checkpoint",
);
const runs = caught.realm.globalObject.getOwnProperty("runs");
check(
    runs?.kind === "data" && runs.value.kind === "number" && runs.value.value === 2,
    "body not repeated",
);

const inspection = new Graph([
    "import '1';",
    "await 0;\nthrow {get constructor() { globalThis.inspected = true; throw new RangeError('secondary'); }};",
]);
inspection.start();
drainScriptJobs(inspection.session);
check(
    inspection.realm.globalObject.getOwnProperty("inspected") === undefined,
    "deferred constructor Get",
);
const inspected = inspectModuleEvaluation(inspection.session, inspection.modules[0]);
check(inspected?.source?.unitId === "m1", "original inspection source");
check(
    inspected?.inspection?.kind === "abrupt" && inspected.inspection.source.unitId === "m1",
    "secondary source",
);
check(inspection.session.inspect().lastAbrupt?.unitId === "m1", "original history restored");

const fatal = new Graph(["await 0; throw {get constructor() { while (true) {} }};"]);
fatal.start();
const exhausted = fatal.finish();
check(exhausted?.inspection?.kind === "resource-limit", "inspection budget retained");
check(
    exhausted?.evaluation.completion.type === "throw" &&
        exhausted.evaluation.completion.origin.kind === "guest",
    "original throw retained",
);

const primitive = new Graph(["await 0; throw undefined;"]);
primitive.start();
const absent = primitive.finish();
check(absent?.inspection?.kind === "absent", "primitive throw");
check(
    absent?.evaluation.completion.type === "throw" &&
        absent.evaluation.completion.value.kind === "undefined",
    "undefined retained",
);

console.log("Module observation passed");
