import { prepareModule } from "../src/module-record.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript } from "../src/script-execution.js";
import { Realm } from "../src/realm.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
const realm = new Realm((_line: string) => {}, "script");
for (const text of [
    "export let count=1; export function increment(){count++;}",
    "import {count,increment} from './counter'; increment(); export const seen=count;",
    "export default function(){}",
    "export default async function* named(){yield 1;}",
    "export default class {}",
    "export default class Named {method(){return Named;}}",
    "export const {nested:[x,...rest]}={nested:[1,2]};",
    "export default (function inner(){return inner;});",
    "export default await 1;",
]) {
    const prepared = prepareModule({ id: "source", text }, realm);
    check(prepared.kind === "ready", "prepare " + text);
}
const source =
    "import x from 'dep' with {type:'json'}; export {x}; export default function named(){return x;}";
const prepared = prepareModule({ id: "module", text: source }, realm);
if (prepared.kind !== "ready") {
    throw new Error("module preparation");
}
const first = prepared.record.inspectModule();
if (first === null) {
    throw new Error("module metadata");
}
check(
    first.requests.length === 1 && first.imports.length === 1 && first.exports.length === 2,
    "module entries",
);
first.requests[0] = { specifier: "changed", attributes: [] };
first.imports.length = 0;
first.exports.length = 0;
first.hasTopLevelAwait = true;
const second = prepared.record.inspectModule();
check(
    second !== null &&
        second.requests[0].specifier === "dep" &&
        second.requests[0].attributes[0].value === "json" &&
        second.imports.length === 1 &&
        second.exports.length === 2 &&
        !second.hasTopLevelAwait,
    "metadata snapshots cannot alter the record",
);
const nodes = prepared.record.inspectNodes();
check(nodes.scopes[1].text === "function named(){return x;}", "function source is preserved");
let rejected = false;
const session = createScriptSession();
try {
    evaluateScript(session, prepared.record);
} catch (error) {
    rejected =
        error instanceof Error && error.message === "Module record requires module evaluation";
}
check(rejected && session.inspect().active === null, "module cannot enter Script evaluation");
const script = prepareBoundedScript({ id: "script", text: "let value=1;" }, realm);
check(
    script.kind === "ready" && script.record.inspectModule() === null,
    "Script has no module metadata",
);
const invalid = prepareModule({ id: "invalid", text: "export {missing};" }, realm);
check(
    invalid.kind === "blocked" &&
        invalid.goal === "Module" &&
        invalid.rejection.kind === "syntax-error",
    "module early errors retain their goal",
);
const legacy = prepareModule(
    { id: "legacy", text: "export {};" },
    new Realm((_line: string) => {}),
);
check(legacy.kind === "profile-rejected", "legacy Realm is rejected");
console.log("Module records passed");
