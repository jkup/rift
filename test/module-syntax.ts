import { check } from "./support/check.js";
import {
    parseModulePreparation,
    type ModuleDeclarationPreparation,
} from "../src/parser-module-source.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { Realm } from "../src/realm.js";
import type { DeclarationNodes } from "../src/script-declaration-types.js";

function parse(text: string): ModuleDeclarationPreparation {
    const nodes: DeclarationNodes = {
        source: { text: "" },
        body: [],
        scopes: new Map(),
        declarations: new Map(),
        assignmentNameEligible: new Map(),
        argumentsScopes: new Set(),
        freeArguments: [],
    };
    return parseModulePreparation({ id: "module", text }, nodes);
}
function ready(text: string): Extract<ModuleDeclarationPreparation, { kind: "complete" }> {
    const result = parse(text);
    if (result.kind !== "complete") {
        throw new Error(text + ": " + result.diagnostic.message);
    }
    check(result.goal === "Module" && result.bodyPlan.strictness.strict, "module strictness");
    return result;
}
for (const source of [
    "",
    "#! module\nexport {};",
    "import 'side';",
    "import '('; import '.';",
    "import main from 'dep'; export {main as default};",
    "import * as ns from 'dep'; export {ns};",
    "import main, * as ns from 'dep'; export {main, ns};",
    "import main, {a, b as c,} from 'dep'; export {main, a, c};",
    "import {'space name' as x, default as y, if as z} from 'dep'; export {x as 'space name', y, z};",
    "import {as as as} from 'dep'; export {as};",
    "import {} from 'dep'; export {} from 'other';",
    "export * from 'dep'; export * as ns from 'other';",
    "export {default, if as 'space name', 'string name' as another} from 'dep';",
    "export let a=1,b=2; export const c=3; export var d,e;",
    "export const {a:x,b:{c:y},...z}={}; export let [first,,...rest]=[];",
    "export const {}={}; export const []=[];",
    "export function f(){} export async function g(){} export function* h(){} export class C{}",
    "export {later}; let later=1;",
    "import {x} from 'dep'; {let x=1;} export {x};",
    "var x; var x; export {x};",
    "import value from 'json' with {type:'json', extra:'a',}; export {value};",
    "export * from 'json' with {'type':'json'};",
    "await 1; export let x = await 2;",
    "for await (const x of []) {}",
    "async function f(){await 1;} export {f};",
    "const obj={await:1, import:'x', export:'y'}; export {obj};",
    "export const matcher=/import|export/; export const text='import export';",
    "export default 1;",
    "export default function(){}",
    "export default function named(){} export {named};",
    "export default function*(){}",
    "export default async function(){}",
    "export default async function* named(){} export {named};",
    "export default class {}",
    "export default class Named {} export {Named};",
    "export default class extends null {}",
    "export default ()=>1;",
    "export default (function inner(){});",
    "export default await 1;",
    "export default async\nfunction separate(){}",
]) {
    ready(source);
}
for (const source of [
    "import x 'dep';",
    "import x, from 'dep';",
    "import * x from 'dep';",
    "import {x as} from 'dep';",
    "import {'x'} from 'dep';",
    "import {if} from 'dep';",
    "import x from 1;",
    "import 'dep' with {type: 1};",
    "import 'dep' with {type:'json', 'type':'json'};",
    "import {x as await} from 'dep';",
    "import {x as eval} from 'dep';",
    "import {x as arguments} from 'dep';",
    "import {x as let} from 'dep';",
    "import {x as static} from 'dep';",
    "import {'\ud800' as x} from 'dep';",
    "export {'x'};",
    "export * from;",
    "export * as ns 'dep';",
    "export {x as '\udc00'} from 'dep';",
    "export async;",
    "export 1;",
    "<!-- comment\nexport {};",
    "--> comment\nexport {};",
    "function f(await){}",
    "function f(){let await;}",
    "function f(){await;}",
    "class C { static {for await (const x of []){}} }",
    "with ({}) {}",
    "let public;",
    "let eval;",
    "let arguments;",
    "return 1;",
    "{ import x from 'dep'; }",
    "function f(){export let x;}",
    "export default;",
    "export default 1,2;",
    "export default var x;",
    "export default function await(){}",
]) {
    check(parse(source).kind === "blocked", "reject " + source);
}
for (const source of [
    "import {x,x} from 'dep';",
    "import x from 'dep'; let x;",
    "import x from 'dep'; var x;",
    "import x from 'dep'; {var x;}",
    "import x from 'dep'; function x(){}",
    "function x(){} function x(){}",
    "function x(){} var x;",
    "let x; export {x,x};",
    "export * as x from 'dep'; export {y as x} from 'other';",
    "export {missing};",
    "{let local;} export {local};",
    "export default 1; export default 2;",
    "export default function f(){}; let f;",
    "export default (function inner(){}); export {inner};",
    "export default function(){}; export {value as default} from 'dep';",
]) {
    const result = parse(source);
    check(
        result.kind === "blocked" && result.rejection.kind === "syntax-error",
        "module early error " + source,
    );
}
const phased = ready(`
    import source x from 'dep';
    import defer * as ns from 'dep';
    import 'dep';
    import source y from 'dep';
    import source z from 'dep' with {type:'text'};
`);
check(
    phased.syntax.requests.length === 4 &&
        phased.syntax.requests[0].phase === "source" &&
        phased.syntax.requests[1].phase === "defer" &&
        phased.syntax.requests[2].phase === "evaluation" &&
        phased.syntax.imports[2].request === 0 &&
        phased.syntax.dependencySlots.join() === "0,0,0,3",
    "request phases share identity only when their attributes match",
);
const metadata = ready(
    "import d, {a as b} from 'dep' with {z:'2',a:'1'}; export {b as x}; export * from 'dep' with {a:'1',z:'2'}; export * as ns from 'other';",
);
check(
    metadata.syntax.requests.length === 2,
    "requests deduplicated independently of attribute order",
);
check(
    metadata.syntax.requests[0].specifier === "dep" &&
        metadata.syntax.requests[0].attributes[0].key === "a",
    "request attributes",
);
check(
    metadata.syntax.imports.length === 2 &&
        metadata.syntax.imports[0].importName === "default" &&
        metadata.syntax.imports[1].local.name === "b",
    "import entries",
);
check(
    metadata.syntax.exports.length === 3 &&
        metadata.syntax.exports[0].kind === "local" &&
        metadata.syntax.exports[1].kind === "star" &&
        metadata.syntax.exports[2].kind === "namespace",
    "export entries",
);
check(ready("await 1;").syntax.hasTopLevelAwait, "top-level await flag");
check(ready("for await (let x of []){}").syntax.hasTopLevelAwait, "top-level for-await flag");
check(!ready("async function f(){await 1;}").syntax.hasTopLevelAwait, "nested await is separate");
const anonymousDefault = ready("export default function(){}");
check(
    anonymousDefault.bodyPlan.declarations[0].kind === "function" &&
        anonymousDefault.bodyPlan.declarations[0].site.name === "*default*" &&
        anonymousDefault.bodyPlan.functions[0].declaration === 0,
    "anonymous default function is hoisted",
);
const namedDefault = ready("export default function named(){}");
const namedExport = namedDefault.syntax.exports[0];
check(
    namedExport.kind === "local" &&
        namedExport.exportName === "default" &&
        namedExport.localName === "named",
    "named default exports the live local binding",
);
const expressionDefault = ready("export default (function inner(){});");
check(
    expressionDefault.bodyPlan.declarations[0].kind === "const" &&
        expressionDefault.bodyPlan.functions[0].declaration === null,
    "default function expression is evaluated later",
);
check(ready("export default await 1;").syntax.hasTopLevelAwait, "awaited default value");
const realm = new Realm((_line: string) => {}, "script");
for (const source of ["import 'dep';", "export let x=1;", "await 1;"]) {
    check(
        prepareBoundedScript({ id: "script", text: source }, realm).kind !== "ready",
        "Script goal unchanged",
    );
}
console.log("Module syntax passed");
