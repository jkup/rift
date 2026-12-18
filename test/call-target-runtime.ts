import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";

function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function run(text: string, expected: string): void {
    const output: string[] = [];
    const realm = new Realm((line: string) => {
        output.push(line);
    }, "script");
    const session = createScriptSession({ maxSteps: 100000, maxCalls: 64 });
    const prepared = prepareBoundedScript({ id: "call-target-runtime", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind !== "ready") {
        return;
    }
    const result = evaluateScript(session, prepared.record).completion;
    check(result.type === "normal", "evaluation: " + text);
    const drained = drainScriptJobs(session);
    check(drained.failures.length === 0, "jobs: " + text);
    check(output.join("\n") === expected, "output " + output.join("\n") + ": " + text);
}
const prelude = `var log='';
function f(x){log+='f'+(x===undefined?'':x);return {valueOf(){log+='coerce';return 1}}}
function rhs(){log+='rhs';return 2}`;
const operations = [
    "=",
    "+=",
    "-=",
    "*=",
    "/=",
    "%=",
    "**=",
    "<<=",
    ">>=",
    ">>>=",
    "&=",
    "|=",
    "^=",
];
for (const op of operations) {
    run(
        prelude +
            "try{f()" +
            op +
            "rhs()}catch(e){log+=e instanceof ReferenceError}console.log(log)",
        "ftrue",
    );
    run(
        prelude +
            "function* g(){try{f(yield 1)" +
            op +
            "rhs()}finally{log+='finally'}}var i=g();console.log(i.next().value);try{i.next(7)}catch(e){log+=e instanceof ReferenceError}console.log(log);console.log(i.next().done)",
        "1\nf7finallytrue\ntrue",
    );
    run(
        prelude +
            "async function g(){try{f(await 7)" +
            op +
            "rhs()}catch(e){log+=e instanceof ReferenceError}finally{log+='finally'}console.log(log)}g();",
        "f7truefinally",
    );
}
for (const target of ["f()++", "f()--", "++f()", "--f()", "(f())=rhs()", "f()=f()=rhs()"]) {
    run(
        prelude + "try{" + target + "}catch(e){log+=e instanceof ReferenceError}console.log(log)",
        "ftrue",
    );
}
for (const target of ["f(yield 1)++", "--f(yield 1)"]) {
    run(
        prelude +
            "function* g(){try{" +
            target +
            "}catch(e){log+=e instanceof ReferenceError}}var i=g();i.next();i.next(3);console.log(log)",
        "f3true",
    );
}
run("var marker={};function f(){throw marker}try{f()=1}catch(e){console.log(e===marker)}", "true");
run(
    "var log='';var o={get f(){log+='get';return function(){log+=this===o;return 0}}};try{o.f()=1}catch(e){log+=e instanceof ReferenceError}console.log(log)",
    "gettruetrue",
);
run(prelude + "for(f() of []){} for(f() in {}){} console.log(log==='')", "true");
run(
    prelude +
        "try{for(f() in {a:1}){log+='body'}}catch(e){log+=e instanceof ReferenceError}console.log(log)",
    "ftrue",
);
const iterable = `var iterable={[Symbol.iterator](){log+='iterator';return {next(){log+='next';return {value:1,done:false}},return(){log+='close';return {done:true}}}}};`;
run(
    prelude +
        iterable +
        "try{for(f() of iterable){log+='body'}}catch(e){log+=e instanceof ReferenceError}console.log(log)",
    "iteratornextfclosetrue",
);
run(
    prelude +
        iterable +
        "function* g(){try{for(f(yield 2) of iterable){log+='body'}}catch(e){log+=e instanceof ReferenceError}}var i=g();console.log(i.next().value);console.log(log);i.next(7);console.log(log)",
    "2\niteratornext\niteratornextf7closetrue",
);
run(
    prelude +
        iterable +
        "function* g(){for(f(yield 2) of iterable){log+='body'}}var i=g();i.next();console.log(i.return(9).value);console.log(log)",
    "9\niteratornextclose",
);
run(
    prelude +
        "function* g(){try{for(f(yield 2) in {a:1}){log+='body'}}catch(e){log+=e instanceof ReferenceError}}var i=g();i.next();i.next(7);console.log(log)",
    "f7true",
);
run(
    prelude +
        iterable +
        "async function g(){try{for(f(await 7) of iterable){log+='body'}}catch(e){log+=e instanceof ReferenceError}console.log(log)}g()",
    "iteratornextf7closetrue",
);
run(
    prelude +
        iterable +
        "async function g(){try{for await(f(await 7) of iterable){log+='body'}}catch(e){log+=e instanceof ReferenceError}console.log(log)}g()",
    "iteratornextf7closetrue",
);
run(
    prelude +
        "async function* g(){try{f(await 7) = yield 1}catch(e){log+=e instanceof ReferenceError}}g().next().then(r=>console.log(log+':'+r.done));",
    "f7true:true",
);
run(
    prelude +
        "function* g(){try{f()=yield 1}catch(e){log+=e instanceof ReferenceError}}console.log(g().next().done);console.log(log)",
    "true\nftrue",
);
console.log("call target runtime passed");
