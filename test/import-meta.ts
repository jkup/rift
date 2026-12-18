import { prepareModule, evaluateModuleGraph } from "../src/module-record.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { Realm } from "../src/realm.js";
import type { Value } from "../src/runtime.js";

function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
const realm = new Realm((_line: string) => {}, "script");
const session = createScriptSession();
function run(text: string): void {
    const prepared = prepareBoundedScript({ id: "observer", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare observer");
    }
    const result = evaluateScript(session, prepared.record).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
function expose(name: string, value: Value): void {
    realm.globalObject.bootstrapDefine(name, { value, writable: true, configurable: true });
}
function evaluate(text: string, name: string): void {
    const prepared = prepareModule({ id: name, text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare module: " + text);
    }
    const module = realm.modules.record(prepared.record);
    const result = evaluateModuleGraph(session, module).completion;
    check(result.type === "normal", "module evaluation");
    if (module.namespace === null || result.type !== "normal") {
        throw new Error("module namespace");
    }
    expose(name, { kind: "object", object: module.namespace });
    expose("pending", result.value);
}
evaluate(
    "export const meta=import.meta; export function get(){return import.meta;} export const arrow=()=>import.meta; export class C { static meta=import.meta; get(){return import.meta;} }",
    "a",
);
run(
    "Object.getPrototypeOf(a.meta)===null && Object.isExtensible(a.meta) && a.meta===a.get() && a.meta===a.arrow() && a.meta===a.C.meta && a.meta===(new a.C()).get()",
);
run(
    "(a.meta.x=7,a.get().x===7 && Object.getOwnPropertyDescriptor(a.meta,'x').writable && delete a.meta.x && !('x' in a.get()))",
);
evaluate("export default import.meta; export const meta=import.meta;", "b");
run("b.default===b.meta && b.meta!==a.meta");
evaluate(
    "export const meta=import.meta; await 0; export const later=import.meta; export const same=meta===later;",
    "c",
);
run("(()=>{try{c.later;return false;}catch(e){return e instanceof ReferenceError;}})()");
let drained = drainScriptJobs(session);
check(drained.failures.length === 0 && !drained.fatal, "await jobs");
run("c.same && c.meta===c.later && c.meta!==a.meta");
evaluate(
    "export const meta=import.meta; export function direct(){try{eval('import.meta');return false;}catch(e){return e instanceof SyntaxError;}} export function dynamic(){try{Function('return import.meta;');return false;}catch(e){return e instanceof SyntaxError;}}",
    "d",
);
run("d.direct() && d.dynamic()");
evaluate(
    "import.meta.C=class {}; export const instance=new import.meta.C; export const C=import.meta.C;",
    "e",
);
run("e.instance instanceof e.C");
evaluate("import.meta.tag = s=>s[0]; export const text=import.meta.tag`text`;", "f");
run("f.text==='text'");
for (const text of [
    "import.meta",
    "function f(){return import.meta;}",
    "(()=>import.meta)",
    "class C{static meta=import.meta;}",
]) {
    check(
        prepareBoundedScript({ id: "script", text }, realm).kind !== "ready",
        "Script rejects: " + text,
    );
}
for (const text of [
    "import.other;",
    "import['meta'];",
    "import.meta=1;",
    "import.meta++;",
    "impo\\u0072t.meta;",
    "import.m\\u0065ta;",
    "import.'meta';",
]) {
    check(
        prepareModule({ id: "invalid-module", text }, realm).kind !== "ready",
        "Module rejects: " + text,
    );
}
drained = drainScriptJobs(session);
check(drained.failures.length === 0 && !drained.fatal, "final jobs");
console.log("import.meta passed");
