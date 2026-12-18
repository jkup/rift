import { ModuleSourceHost } from "../src/host/module-source-host.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { Realm } from "../src/realm.js";
import type { ModuleRequest } from "../src/module-syntax.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
const realm = new Realm((_line: string) => {}, "script");
const session = createScriptSession();
const self =
    "import source from 'self.js' with {type:'text'}; globalThis.effects++; export default source;";
const sources = new Map<string, string>([
    ["self.js", self],
    ["empty", ""],
    ["invalid.js", "\ufeff@invalid\r\n\0\u{1f600}\ud800"],
    ["data.json", '{"value":42}'],
    ["bad.json", "{not json}"],
    ["named.js", "import {missing} from 'empty' with {type:'text'};"],
    ["namespace.js", "import * as ns from 'self.js' with {type:'text'}; export {ns};"],
    ["reverse.js", "globalThis.effects++; export default 7;"],
]);
const reads = new Map<string, number>();
new ModuleSourceHost(
    realm,
    (_referrer: string, request: ModuleRequest): string | null =>
        request.specifier.replace("./", ""),
    (id: string): string | null => {
        reads.set(id, (reads.get(id) ?? 0) + 1);
        return sources.get(id) ?? null;
    },
).install();
function run(text: string): void {
    const prepared = prepareBoundedScript({ id: "observer", text }, realm);
    if (prepared.kind !== "ready") {
        throw new Error("prepare: " + text);
    }
    const result = evaluateScript(session, prepared.record).completion;
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}
function drain(): void {
    const drained = drainScriptJobs(session);
    check(!drained.fatal && drained.failures.length === 0, "text jobs");
}
run(
    "var effects=0, values=[], errors=[]; for(const name of ['self.js','empty','invalid.js','data.json','bad.json']) {import(name,{with:{type:'text'}}).then(ns=>values.push(ns),e=>errors.push(e));} true",
);
drain();
run(
    "effects===0 && errors.length===0 && values.length===5 && values[1].default==='' && values[2].default==='\\ufeff@invalid\\r\\n\\0\\u{1f600}\\ud800' && values[3].default==='{\"value\":42}' && values[4].default==='{not json}'",
);
run(
    "values.every(ns=>Reflect.ownKeys(ns).map(String).join(',')==='default,Symbol(Symbol.toStringTag)' && Object.getPrototypeOf(ns)===null && !Object.isExtensible(ns))",
);
run(
    "var executable, again, namespace; import('self.js').then(ns=>executable=ns); import('./self.js',{with:{type:'text'}}).then(ns=>again=ns); import('namespace.js').then(ns=>namespace=ns.ns); true",
);
drain();
run(
    "effects===1 && executable!==again && executable.default===again.default && again===values[0] && namespace===again && !Reflect.set(again,'default','changed')",
);
check(reads.get("self.js") === 2, "one read per canonical identity and format");
run(
    "var json, reverse, reverseText; import('data.json',{with:{type:'json'}}).then(ns=>json=ns); import('reverse.js').then(ns=>reverse=ns); true",
);
drain();
run("json!==values[3] && json.default.value===42 && reverse.default===7 && effects===2");
run("import('reverse.js',{with:{type:'text'}}).then(ns=>reverseText=ns); true");
drain();
run("reverseText!==reverse && typeof reverseText.default==='string' && effects===2");
check(
    reads.get("reverse.js") === 2 && reads.get("data.json") === 2,
    "code and JSON retain separate text entries",
);
run(
    "errors=[]; import('named.js').catch(e=>errors.push(e)); import('missing',{with:{type:'text'}}).catch(e=>errors.push(e)); import('self.js',{with:{type:'unknown'}}).catch(e=>errors.push(e)); import('data.json').catch(e=>errors.push(e)); true",
);
drain();
run(
    "errors.length===4 && errors.filter(e=>e instanceof SyntaxError).length===1 && errors.filter(e=>e instanceof TypeError).length===3",
);
check(
    reads.get("self.js") === 2 && reads.get("data.json") === 2,
    "cache hits cannot bypass attribute checks",
);
console.log("Text modules passed");
