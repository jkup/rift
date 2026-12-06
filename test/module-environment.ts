import { ModuleEnvironment } from "../src/module-environment.js";
import { Realm } from "../src/realm.js";
import { prepareBoundedScript } from "../src/script-record.js";
import {
    ScriptDeclarativeEnvironment,
    getScriptBinding,
    putScriptBinding,
    resolveScriptBinding,
    scriptIdentifierReceiver,
    type ScriptEnvironment,
    type ScriptBindingReference,
} from "../src/script-environment.js";
import { validateScriptEnvironment } from "../src/script-environment-validation.js";
import {
    UNDEFINED,
    normal,
    sameValue,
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
    check(result.type === "normal" && sameValue(result.value, expected), "binding value");
}
function error(result: ValueCompletion, expected: string): void {
    check(result.type === "throw" && result.diagnostic.name === expected, expected);
}
function capture(environment: ScriptEnvironment, name: string): ScriptBindingReference {
    const result = resolveScriptBinding(environment, name, loc);
    if (result.type !== "normal") {
        throw new Error("resolve binding");
    }
    return result.reference;
}
function invariant(action: () => void, expected: string): void {
    let caught = false;
    try {
        action();
    } catch (failure) {
        caught = failure instanceof Error && failure.message === expected;
    }
    check(caught, expected);
}
const realm = new Realm((_line: string) => {}, "script");
const loc: Location = { line: 4, column: 2 };
const context: OperationContext = {
    realm,
    call: (_callee: Value, _receiver: Value, _args: Value[], _loc: Location): ValueCompletion => {
        throw new Error("unexpected call");
    },
    tick: (_loc: Location): ValueCompletion => normal(),
};
const global: ScriptEnvironment = { kind: "global", record: realm.globalEnvironment };
const exporter = new ModuleEnvironment(global);
const importer = new ModuleEnvironment(global);
value(exporter.createMutableBinding("count", loc), UNDEFINED);
value(exporter.createImmutableBinding("fixed", loc), UNDEFINED);
value(importer.createImportBinding("alias", exporter, "count", context, loc), UNDEFINED);
value(importer.createImportBinding("constant", exporter, "fixed", context, loc), UNDEFINED);
const imported = capture(new ScriptDeclarativeEnvironment(importer), "alias");
check(imported.base === importer && imported.strict, "import resolves through nested scope");
error(getScriptBinding(imported, context), "ReferenceError");
error(putScriptBinding(imported, { kind: "number", value: 99 }, context), "TypeError");
value(exporter.initializeBinding("count", { kind: "number", value: 1 }, context, loc), UNDEFINED);
value(getScriptBinding(imported, context), { kind: "number", value: 1 });
value(exporter.setMutableBinding("count", { kind: "number", value: 2 }, context, loc), UNDEFINED);
value(getScriptBinding(imported, context), { kind: "number", value: 2 });
error(putScriptBinding(imported, UNDEFINED, context), "TypeError");
error(importer.setMutableBinding("alias", UNDEFINED, context, loc, false), "TypeError");
value(
    exporter.initializeBinding("fixed", { kind: "string", value: "fixed" }, context, loc),
    UNDEFINED,
);
value(getScriptBinding(capture(importer, "constant"), context), { kind: "string", value: "fixed" });
const deleted = importer.deleteBinding("alias");
check(deleted.type === "normal" && !deleted.value, "imports cannot be deleted");
value(getScriptBinding(imported, context), { kind: "number", value: 2 });
check(importer.thisValue.kind === "undefined", "module this binding");
check(scriptIdentifierReceiver(imported).kind === "undefined", "import call receiver");
check(capture(importer, "Object").base === global, "global fallback");
check(capture(importer, "count").base === null, "exporter locals remain private");
validateScriptEnvironment(new ScriptDeclarativeEnvironment(importer), realm);
invariant(() => {
    importer.createMutableBinding("alias", loc);
}, "binding already exists: alias");
invariant(() => {
    importer.createImportBinding("alias", exporter, "fixed", context, loc);
}, "binding already exists: alias");
invariant(() => {
    exporter.createImportBinding("chain", importer, "alias", context, loc);
}, "import target must be a resolved local binding: alias");
invariant(() => {
    importer.createImportBinding("missing", exporter, "absent", context, loc);
}, "import target must be a resolved local binding: absent");
const absent = importer.hasBinding("missing", loc);
check(absent.type === "normal" && !absent.value, "failed import leaves no binding");

// A cycle is a pair of live references, not a recursively copied value graph.
value(importer.createMutableBinding("own", loc), UNDEFINED);
value(exporter.createImportBinding("back", importer, "own", context, loc), UNDEFINED);
error(getScriptBinding(capture(exporter, "back"), context), "ReferenceError");
value(importer.initializeBinding("own", { kind: "number", value: 3 }, context, loc), UNDEFINED);
value(getScriptBinding(capture(exporter, "back"), context), { kind: "number", value: 3 });
const shadow = new ScriptDeclarativeEnvironment(importer);
shadow.createMutableBinding("alias", loc);
shadow.initializeBinding("alias", { kind: "number", value: 4 }, context, loc);
value(getScriptBinding(capture(shadow, "alias"), context), { kind: "number", value: 4 });
value(getScriptBinding(imported, context), { kind: "number", value: 2 });

const prepared = prepareBoundedScript(
    { id: "arrow", text: '"use strict"; const f = () => this;' },
    realm,
);
if (prepared.kind !== "ready") {
    throw new Error("arrow preparation");
}
const arrow = prepared.record.materializeFunction(1, shadow, null, context);
if (arrow.type !== "normal" || arrow.value.kind !== "object") {
    throw new Error("arrow materialization");
}
const callable = arrow.value.object.callable;
if (callable === null || callable.kind !== "script-guest") {
    throw new Error("arrow callable");
}
const activation = prepared.record.createFunctionEnvironment(
    callable,
    realm.globalThisValue,
    context,
);
check(
    activation.type === "normal" && activation.environment.thisValue.kind === "undefined",
    "arrow captures module this",
);
console.log("Module environments passed");
