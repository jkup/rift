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
const sources = new Map<string, string>([
    ["object.json", '{"a":1,"__proto__":{"safe":true}}'],
    ["array.json", "[1,2,3]"],
    ["fresh.json", "[4,5]"],
    ["null.json", "null"],
    ["number.json", "-0"],
    ["string.json", '"hi"'],
    ["boolean.json", "true"],
    ["invalid.json", "{a:1}"],
    ["script.js", "export default 1;"],
    [
        "static.js",
        "import value from 'object.json' with {type:'json'}; import * as ns from 'object.json' with {type:'json'}; export {value,ns};",
    ],
    ["named.js", "import {a} from 'object.json' with {type:'json'}; export {a};"],
]);
let reads = 0;
new ModuleSourceHost(
    realm,
    (_referrer: string, request: ModuleRequest): string | null => request.specifier,
    (id: string): string | null => {
        reads++;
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
    check(!drained.fatal && drained.failures.length === 0, "JSON jobs");
}
run(
    "var values=[], errors=[]; for(const name of ['object','array','null','number','string','boolean']){import(name+'.json',{with:{type:'json'}}).then(ns=>values.push(ns),e=>errors.push(e));} true",
);
drain();
run(
    "errors.length===0 && values.length===6 && values[0].default.a===1 && Object.getPrototypeOf(values[0].default)===Object.prototype && values[0].default.__proto__.safe && Array.isArray(values[1].default) && values[2].default===null && Object.is(values[3].default,-0) && values[4].default==='hi' && values[5].default===true",
);
run(
    "values.every(ns=>Reflect.ownKeys(ns).map(String).join(',')==='default,Symbol(Symbol.toStringTag)')",
);
run("var again; import('object.json',{with:{type:'json'}}).then(x=>again=x); true");
drain();
run(
    "again===values[0] && (again.default.a=7,again.default.b=8,delete again.default.__proto__,values[0].default.a===7 && values[0].default.b===8)",
);
check(reads === 6, "JSON cached after first parse");
run("var stat; import('static.js').then(x=>stat=x); true");
drain();
run("stat.value===again.default && stat.ns===again");

run(
    "errors=[]; import('object.json').catch(e=>errors.push(e)); import('object.json',{with:{type:'unsupported'}}).catch(e=>errors.push(e)); import('script.js',{with:{type:'json'}}).catch(e=>errors.push(e)); true",
);
drain();
run("errors.length===3 && errors.every(e=>e instanceof TypeError)");
check(reads === 7, "type errors rejected before reads, including cache hits");
run(
    "errors=[]; import('invalid.json',{with:{type:'json'}}).catch(e=>errors.push(e)); import('named.js').catch(e=>errors.push(e)); true",
);
drain();
run("errors.length===2 && errors.every(e=>e instanceof SyntaxError)");

run(
    "var oldParse=JSON.parse; JSON.parse=()=>{throw 'tampered';}; var immutableParser; import('fresh.json',{with:{type:'json'}}).then(x=>immutableParser=x.default); JSON.parse=oldParse; true",
);
drain();
run(
    "immutableParser!==values[1].default && immutableParser.join(',')==='4,5' && (immutableParser.push(6),immutableParser.length===3)",
);

run(
    "var attrsOrder=[]; var attrs=new Proxy({type:'json'}, {ownKeys(){attrsOrder.push('keys');return ['hidden',Symbol(),'type'];},getOwnPropertyDescriptor(o,k){attrsOrder.push(k);return {enumerable:k==='type',configurable:true};},get(o,k){attrsOrder.push('get:'+k);return o[k];}}); import('object.json',{with:attrs}).then(x=>again=x); attrsOrder.join(',')==='keys,hidden,type,get:type'",
);
drain();
run("again===values[0]");
console.log("JSON modules passed");
