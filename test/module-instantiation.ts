import { prepareModule } from "../src/module-record.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { Realm } from "../src/realm.js";
import {
    normal,
    UNDEFINED,
    sameValue,
    resourceFailure,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../src/runtime.js";
import type { Location } from "../src/syntax.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
function value(result: ValueCompletion, expected: Value): void {
    check(result.type === "normal" && sameValue(result.value, expected), "value");
}
function ready(text: string) {
    const prepared = prepareModule({ id: "module", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare module");
    }
    return prepared.record;
}
const realm = new Realm((_line: string) => {}, "script");
const loc: Location = { line: 1, column: 1 };
let steps = 0;
let limit = 1000;
const context: OperationContext = {
    realm,
    call: (_callee: Value, _receiver: Value, _args: Value[], _loc: Location): ValueCompletion => {
        throw new Error("unexpected instantiation call");
    },
    tick: (site: Location): ValueCompletion => {
        steps++;
        return steps > limit
            ? resourceFailure("steps", steps, limit, "module setup", site)
            : normal();
    },
};
const exporter = ready(
    "export let count; export var ordinary; export const fixed=3; export class C{}; export function inc(){count++;return count;} export default function(){return this;}",
);
value(exporter.allocateModuleEnvironment(context), UNDEFINED);
const exporting = exporter.moduleEnvironment();
for (const name of ["count", "fixed", "C", "inc", "*default*"]) {
    const result = exporting.getBindingValue(name, context, loc);
    check(
        result.type === "throw" && result.diagnostic.name === "ReferenceError",
        "uninitialized " + name,
    );
}
value(exporting.getBindingValue("ordinary", context, loc), UNDEFINED);
value(exporter.initializeModuleFunctions(context), UNDEFINED);
const inc = exporting.getBindingValue("inc", context, loc);
if (inc.type !== "normal" || inc.value.kind !== "object") {
    throw new Error("hoisted function");
}
const firstFunction = inc.value;
value(exporter.allocateModuleEnvironment(context), UNDEFINED);
value(exporter.initializeModuleFunctions(context), UNDEFINED);
check(exporter.moduleEnvironment() === exporting, "one module environment");
value(exporting.getBindingValue("inc", context, loc), firstFunction);
const importer = ready(
    "import {count,inc} from 'dep'; export function read(){return count;} export function update(){return inc();} export function bad(){count=0;}",
);
value(importer.allocateModuleEnvironment(context), UNDEFINED);
const importing = importer.moduleEnvironment();
importing.createImportBinding("count", exporting, "count", context, loc);
importing.createImportBinding("inc", exporting, "inc", context, loc);
value(importer.initializeModuleFunctions(context), UNDEFINED);
for (const name of ["read", "update", "bad"]) {
    const result = importing.getBindingValue(name, context, loc);
    if (result.type !== "normal") {
        throw new Error("importer function");
    }
    realm.globalObject.bootstrapDefine(name, {
        value: result.value,
        writable: true,
        enumerable: true,
        configurable: true,
    });
}
const defaultFunction = exporting.getBindingValue("*default*", context, loc);
if (defaultFunction.type !== "normal") {
    throw new Error("default function");
}
realm.globalObject.bootstrapDefine("defaultFunction", {
    value: defaultFunction.value,
    writable: false,
    enumerable: false,
    configurable: false,
});
function passes(text: string): void {
    const prepared = prepareBoundedScript({ id: "caller", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare caller");
    }
    const result = evaluateScript(createScriptSession(), prepared.record).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
passes("(()=>{try{read();return false;}catch(e){return e instanceof ReferenceError;}})()");
exporting.initializeBinding("count", { kind: "number", value: 4 }, context, loc);
passes("read()===4 && update()===5 && read()===5");
passes("(()=>{try{bad();return false;}catch(e){return e instanceof TypeError && read()===5;}})()");
passes("defaultFunction.name==='default' && defaultFunction()===undefined");
const interrupted = ready("export let a,b,c;");
limit = steps + 1;
const stopped = interrupted.allocateModuleEnvironment(context);
check(stopped.type === "throw" && stopped.origin.kind === "resource-limit", "allocation budget");
let unavailable = false;
try {
    interrupted.moduleEnvironment();
} catch (error) {
    unavailable =
        error instanceof Error && error.message === "module environment has not been allocated";
}
check(unavailable, "partial allocation is not retained");
limit = 1000;
value(interrupted.allocateModuleEnvironment(context), UNDEFINED);
console.log("Module instantiation passed");
