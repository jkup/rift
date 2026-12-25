import { check } from "./support/check.js";
import { define, fresh, own } from "./support/script-realm.js";
import { run } from "./support/script-runner.js";
import { ModuleSourceHost } from "../src/host/module-source-host.js";
import { Test262Host } from "../src/host/test262-host.js";
import type { ModuleRequest } from "../src/module-syntax.js";
import type { Realm } from "../src/realm.js";
import { createScriptSession, drainScriptJobs, evaluateScript } from "../src/script-execution.js";
import { prepareBoundedScript, type ExecutableScript } from "../src/script-record.js";

const realm = fresh();
const session = createScriptSession({ maxSteps: 1000000, maxCalls: 64 });
const other = fresh();
define(realm, "other", other.globalThisValue);

function passes(text: string): void {
    const result = run(text, realm, session);
    check(result.type === "normal" && result.value.kind === "boolean" && result.value.value, text);
}

function drain(): void {
    const jobs = drainScriptJobs(session);
    check(!jobs.fatal && jobs.failures.length === 0, "ShadowRealm jobs completed");
    const state = session.inspect();
    check(state.active === null && state.depth === 0 && state.calls === 0, "idle after jobs");
}

passes(`
    "use strict";
    function throws(fn, error = TypeError) {
        try { fn(); } catch (e) { return Object.getPrototypeOf(e) === error.prototype; }
        return false;
    }
    class Derived extends ShadowRealm {}
    const r = new Derived();
    const second = new ShadowRealm();
    r instanceof Derived && Object.prototype.toString.call(r) === "[object ShadowRealm]" &&
    throws(() => ShadowRealm()) && throws(() => r.evaluate.call(new Proxy(r, {}), "1")) &&
    throws(() => r.evaluate({toString(){ throw 1; }})) &&
    throws(() => r.evaluate("return 1"), SyntaxError) &&
    throws(() => r.evaluate("throw new SyntaxError()")) &&
    r.evaluate("var local = 3; let hidden = 4; local + hidden") === 7 &&
    r.evaluate("typeof hidden") === "undefined" &&
    r.evaluate("'use strict'; var temp = 5; temp") === 5 &&
    r.evaluate("typeof temp") === "undefined" &&
    r.evaluate("local") === 3 && second.evaluate("typeof local") === "undefined" &&
    typeof local === "undefined"
`);
passes(`
    const fn = r.evaluate("function compute(a,b) { return a + b; } compute");
    fn.name === "compute" && fn.length === 2 && fn(2, 3) === 5 &&
    fn !== r.evaluate("compute") && !("prototype" in fn) && throws(() => new fn()) &&
    throws(() => fn.call({}, 1, 2)) && throws(() => fn({})) &&
    throws(() => r.evaluate("({})")) && throws(() => r.evaluate("() => []")()) &&
    r.evaluate("Symbol.for('shared')") === Symbol.for("shared")
`);
passes(`
    let order = "";
    function watch(label) {
        return new Proxy(() => label, {
            get(target, key) { order += label + key; return target[key]; }
        });
    }
    const apply = r.evaluate("(function(arg) { return arg() + this(); })");
    apply.call(watch("T"), watch("A")) === "AT" &&
    order === "AlengthAnameTlengthTname"
`);
// Proxy [[Call]] materializes a guest argument array, including when a
// callable Proxy is used as a metadata getter. Its prototype must stay local.
passes(`
    const inspect = r.evaluate("new Proxy(() => 0, {" +
        "apply(t, value, args) { return Object.getPrototypeOf(args) === Array.prototype; }" +
    "})");
    const mirror = new Proxy(() => 0, {
        apply(t, value, args) { return Object.getPrototypeOf(args) === Array.prototype; }
    });
    const getter = r.evaluate(
        "var target = () => 0;" +
        "var metadata = new Proxy(() => 0, { apply(t, value, args) {" +
        "    globalThis.ok = Object.getPrototypeOf(args) === Array.prototype;" +
        "    return 5;" +
        "}});" +
        "Object.defineProperty(target, 'length', {get: metadata}); target"
    );
    inspect() && r.evaluate("cb => cb()")(mirror) && getter.length === 5 && r.evaluate("ok")
`);
passes(`
    const revoked = r.evaluate("var pair = Proxy.revocable(()=>1, {}); pair.proxy");
    r.evaluate("pair.revoke()");
    order = "";
    throws(() => revoked(watch("R"))) && order === "" &&
    throws(() => r.evaluate("var read = false; throw {get message(){read = true;}}")) &&
    r.evaluate("read") === false
`);
passes(`
    const across = other.ShadowRealm.prototype.evaluate;
    const invoke = across.call(r, "arg => arg()");
    Object.getPrototypeOf(invoke) === other.Function.prototype &&
    throws(() => invoke({}), other.TypeError) &&
    throws(() => invoke(() => { throw 1; }), other.TypeError) &&
    throws(() => across.call(r, "..."), other.SyntaxError) &&
    r.evaluate("cb => { try { cb(); } catch (e) { return e instanceof TypeError; } }")(
        () => { throw 1; }
    )
`);

passes(`
    let bad = 0, coercions = 0;
    const specifier = {toString(){coercions++; return "missing";}};
    const invalidName = {toString(){throw 1;}};
    const receiverError = throws(() => r.importValue.call({}, specifier, "x"));
    const exportError = throws(() => r.importValue(specifier, invalidName));
    r.importValue("missing", "x").catch(e => { if (e instanceof TypeError) bad++; });
    bad === 0 && receiverError && exportError && coercions === 1
`);
drain();
passes("bad === 1");

const sources = new Map<string, string>();
sources.set(
    "counter",
    "await 0; let n=0; export function next(){return ++n;} export const obj={};",
);
sources.set("failure", "await 0; throw new RangeError();");
sources.set("invalid", "export const = 1;");
let reads = 0;
new ModuleSourceHost(
    realm,
    (referrer: string, request: ModuleRequest): string | null =>
        referrer === "generator-start" ? request.specifier : null,
    (id: string): string | null => {
        reads++;
        return sources.get(id) ?? null;
    },
).install();
passes(`
    const first = new ShadowRealm(), sibling = new ShadowRealm();
    let next, again, separate;
    const p = first.importValue("counter", "next");
    p.then(f => next = f);
    first.importValue("counter", "next").then(f => again = f);
    sibling.importValue("counter", "next").then(f => separate = f);
    Object.getPrototypeOf(p) === Promise.prototype && next === undefined
`);
check(reads === 2, "separate Realm caches with shared host resolution");
drain();
passes("next !== again && next() === 1 && again() === 2 && separate() === 1");
passes(`
    first.evaluate("import('counter').then(ns => globalThis.result = ns.next()); void 0");
    for (const id of ["counter", "invalid", "failure", "missing"]) {
        first.importValue(id, "obj").catch(e => { if (e instanceof TypeError) bad++; });
    }
    first.importValue("counter", "absent").catch(e => { if (e instanceof TypeError) bad++; });
    bad === 1 && first.evaluate("typeof result") === "undefined"
`);
drain();
passes("bad === 6 && first.evaluate('result') === 3 && next() === 4");

passes(`
    let foreignNext, foreignError;
    const load = other.ShadowRealm.prototype.importValue;
    const foreignPromise = load.call(first, "counter", "next");
    foreignPromise.then(fn => foreignNext = fn);
    load.call(first, "failure", "x").catch(e => foreignError = e);
    Object.getPrototypeOf(foreignPromise) === other.Promise.prototype
`);
drain();
passes(`
    Object.getPrototypeOf(foreignNext) === other.Function.prototype &&
    Object.getPrototypeOf(foreignError) === other.TypeError.prototype &&
    foreignNext() === 5
`);

const creation = createScriptSession({ maxSteps: 999, maxCalls: 32 });
const refused = run("try { new ShadowRealm(); } catch(e) {}", realm, creation);
check(
    refused.type === "throw" &&
        refused.origin.kind === "resource-limit" &&
        refused.origin.guardCode === "steps",
    "Realm bootstrap consumes the active budget",
);
const limited = createScriptSession({ maxSteps: 4000, maxCalls: 8 });
const records = new Map<ExecutableScript, string>();
const ids = new Map<Realm, string>();
const root = fresh();
ids.set(root, "test");
const host = new Test262Host(limited, records, ids, (_line: string) => {});
host.install(root);
const entry = prepareBoundedScript(
    {
        id: "entry",
        text: `var outside = new ShadowRealm();
            if (!outside.evaluate("typeof $262 === 'undefined' && typeof print === 'undefined'")) throw 1;
            try { outside.evaluate("new ShadowRealm().evaluate('while (true) {}')"); } catch (e) {}`,
    },
    root,
);
if (entry.kind !== "ready") {
    throw new Error("prepare nested ShadowRealm");
}
records.set(entry.record, "entry");
const stop = evaluateScript(limited, entry.record).completion;
check(
    stop.type === "throw" &&
        stop.origin.kind === "resource-limit" &&
        stop.origin.guardCode === "steps",
    "shared step limit",
);
const original = limited.inspect().lastAbrupt;
if (original === null) {
    throw new Error("missing nested source");
}
const site = host.site(original);
const evidence = host.registrations();
check(site.realmId === "realm1" && site.unitId === "dynamic-source1", "child source identity");
check(
    evidence.realms.length === 2 && evidence.realms[1].parent.realmId === "realm0",
    "nested Realm provenance",
);
check(
    evidence.sources[1].parent.unitId === "dynamic-source0" &&
        evidence.sources[1].text === "while (true) {}",
    "nested source provenance",
);

const calls = createScriptSession({ maxSteps: 10000, maxCalls: 8 });
const depth = run(
    "var bounce=outside.evaluate('cb => cb()'); function back(){bounce(back)} try {back()} catch(e){}",
    root,
    calls,
);
check(
    depth.type === "throw" &&
        depth.origin.kind === "resource-limit" &&
        depth.origin.guardCode === "calls",
    "shared call limit",
);
const unsupported = run(
    "try { outside.evaluate('@decorator class C {}') } catch(e) {}",
    root,
    calls,
);
check(
    unsupported.type === "throw" &&
        unsupported.origin.kind === "unsupported-operation" &&
        unsupported.origin.capabilityCode === "runtime.eval-source",
    "unsupported source preserved",
);
define(root, "large", { kind: "string", value: " ".repeat(100001) });
const large = run("outside.evaluate(large)", root, calls);
check(
    large.type === "throw" &&
        large.origin.kind === "resource-limit" &&
        large.origin.guardCode === "source-units",
    "source length limit",
);

sources.set("loop", "await 0; while (true) {}");
const bounded = createScriptSession({ maxSteps: 2000, maxCalls: 32 });
const started = run(
    "var caught = false; first.importValue('loop','x').catch(()=>caught=true);",
    realm,
    bounded,
);
check(started.type === "normal" && drainScriptJobs(bounded).fatal, "fatal import stops job drain");
const caught = own(realm, "caught");
check(caught.kind === "boolean" && !caught.value, "fatal import bypasses guest handlers");
console.log("ShadowRealm passed");
