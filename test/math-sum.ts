import { ExactSum } from "../src/exact-sum.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
function sum(values: number[], expected: number): void {
    const accumulator = new ExactSum();
    for (const value of values) {
        accumulator.add(value);
    }
    check(Object.is(accumulator.result(), expected), "exact sum mismatch: " + values.join(","));
}
sum([], -0);
sum([-0, -0], -0);
sum([-0, 0], 0);
sum([1, -1], 0);
sum([1e16, 1, -1e16], 1);
sum([1, 2 ** -53], 1);
sum([1, 2 ** -53, Number.MIN_VALUE], 1 + Number.EPSILON);
sum([1, 2 ** -53, -Number.MIN_VALUE], 1);
sum([1 + Number.EPSILON, 2 ** -53], 1 + 2 * Number.EPSILON);
sum([Number.MAX_VALUE, Number.MAX_VALUE, -Number.MAX_VALUE], Number.MAX_VALUE);
sum([Number.MAX_VALUE, 2 ** 970], Infinity);
sum([Number.MAX_VALUE, 2 ** 970, -Number.MIN_VALUE], Number.MAX_VALUE);
sum([-Number.MAX_VALUE, -(2 ** 970), Number.MIN_VALUE], -Number.MAX_VALUE);
sum([Number.MIN_VALUE, Number.MIN_VALUE], 2 * Number.MIN_VALUE);
sum([2 ** -1022, -Number.MIN_VALUE], 2 ** -1022 - Number.MIN_VALUE);
sum([Infinity, -Infinity], NaN);
sum([Infinity, NaN], NaN);
sum([-Infinity, -0], -Infinity);
sum([Infinity, Number.MAX_VALUE], Infinity);
for (let exponent = -1074; exponent <= 1023; exponent += 13) {
    const big = 2 ** exponent;
    const small = exponent > -1074 ? 2 ** Math.max(-1074, exponent - 61) : Number.MIN_VALUE;
    sum([big, small, -big], small);
    sum([-big, -small, big], -small);
    sum([small, big, -big], small);
    sum([big, -big, small], small);
}
for (const text of [
    "Math.sumPrecise([1e16,1,-1e16])===1&&Object.is(Math.sumPrecise([]),-0)",
    "var n=0;function* g(){try{yield NaN;yield 1n}finally{n++}}var ok=false;try{Math.sumPrecise(g())}catch(e){ok=e instanceof TypeError}ok&&n===1",
    "var n=0;var o={valueOf(){n++;return 1}};var ok=false;try{Math.sumPrecise([o])}catch(e){ok=e instanceof TypeError}ok&&n===0",
    "var n=0,marker={};var it={[Symbol.iterator](){return this},next(){throw marker},return(){n++;return {}}};var ok=false;try{Math.sumPrecise(it)}catch(e){ok=e===marker}ok&&n===0",
    "var n=0;var it={[Symbol.iterator](){return this},next(){return {value:'x'}},return(){n++;throw 7}};var ok=false;try{Math.sumPrecise(it)}catch(e){ok=e instanceof TypeError}ok&&n===1",
    "var log='';function* g(){yield Infinity;log+='a';yield -Infinity;log+='b';yield 1;log+='c'}Number.isNaN(Math.sumPrecise(g()))&&log==='abc'",
]) {
    const realm = new Realm((_line: string) => {}, "script");
    const prepared = prepareBoundedScript({ id: "sum", text }, realm);
    check(prepared.kind === "ready", "prepare: " + text);
    if (prepared.kind === "ready") {
        const result = evaluateScript(createScriptSession(), prepared.record).completion;
        check(
            result.type === "normal" && result.value.kind === "boolean" && result.value.value,
            "guest: " + text,
        );
    }
}
console.log("Precise summation passed");
