import { check } from "./support/check.js";
import { prepareModule } from "../src/module-record.js";
import { Realm } from "../src/realm.js";

let effects = 0;
const realm = new Realm((_line: string) => {
    effects++;
}, "script");
const invalid = [
    "{import 'x';}",
    "{export const x=1;}",
    "function f(){import 'x';}",
    "function f(){export default 1;}",
    "if(true) export var x=1;",
    "if(true) import 'x';",
    "class C {static{export * from 'x';}}",
    "export const x=1; export {x \\u0061s y};",
    "import {x \\u0061s y} from 'x';",
    "class await {}",
    "(class aw\\u0061it {});",
    "var await;",
    "[import.meta]=[];",
    "[...import.meta]=[];",
    "({x:import.meta}={});",
    "({...import.meta}={});",
    "super;",
    "super.x;",
    "new.target;",
    "return;",
    "import {arguments} from 'x';",
    "import {eval} from 'x';",
    "import '\\0'; import {a,a} from 'x';",
    "import 'x' with {type:'json',type:'json'};",
    "export {'\\ud800' as x} from 'x';",
    "export {missing};",
    "export let x=1; export {x};",
    "export default 1; export default 2;",
    "let x; var x;",
    "function f(){} function f(){}",
];
for (const text of invalid) {
    const prepared = prepareModule({ id: "negative", text: "globalThis.effect=1;" + text }, realm);
    check(
        prepared.kind === "blocked" && prepared.rejection.kind === "syntax-error",
        "certified: " + text,
    );
    for (const veto of [
        "@decorator class Unsupported{}",
        "import.source('x');",
        "import source data from 'x';",
    ]) {
        for (const combined of [text + veto, veto + text]) {
            const blocked = prepareModule({ id: "veto", text: combined }, realm);
            check(
                blocked.kind === "blocked" && blocked.rejection.kind !== "syntax-error",
                "whole Module veto: " + combined,
            );
        }
    }
    // Deferred imports now parse. Neither form can mask an independent early
    // error on either side of the import.
    for (const supported of ["import.defer('x');", "import defer * as ns from 'x';"]) {
        for (const combined of [text + supported, supported + text]) {
            const blocked = prepareModule({ id: "defer", text: combined }, realm);
            check(
                blocked.kind === "blocked" && blocked.rejection.kind === "syntax-error",
                "certified with deferred import: " + combined,
            );
        }
    }
}
for (const text of [
    "import defer * as ns from 'x'; export {ns};",
    "import defer from 'x'; export {defer};",
    "export function lazy() {return import.defer('x');}",
    "import {x as y} from 'x'; export {y as z};",
    "import * as ns from 'x'; export {ns};",
    "export * as ns from 'x';",
    "export default class { static value=import.meta; }",
    "export const value=(await import('x')).default;",
    "export function f(){return import('x');}",
    "export default async function(){return import('x');}",
    "import source from 'x'; export {source};",
    "export const awaitValue=1;",
    "export class C extends Object { constructor(){super();} method(){return super.x;} }",
]) {
    check(prepareModule({ id: "positive", text }, realm).kind === "ready", "valid Module: " + text);
}
const deep = prepareModule(
    { id: "deep", text: "export default " + "(".repeat(300) + "0" + ")".repeat(300) },
    realm,
);
check(deep.kind === "blocked" && deep.rejection.kind === "resource-limit", "Module depth stop");
check(effects === 0, "preparation never executes module code");
console.log("Module certification passed");
