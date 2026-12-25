import {
    asyncHostContract,
    moduleDriverContract,
} from "./test-support/driver-contract-amendments.mjs";
import { readFixtureFileSync as readFileSync } from "./test-support/fixture-files.mjs";
import { sourceStructure } from "./test-support/source-structure.mjs";
import test from "node:test";
import assert from "node:assert/strict";

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { parseScriptDriverResult } from "./script-driver-result.mjs";
import { parseScriptEnvelope } from "./script-result.mjs";
import { runtimeCodes } from "./runtime-capability-codes.mjs";
import { guards, guardPhaseAllowed } from "./script-resource-guards.mjs";
const original = JSON.parse(
    readFileSync(
        new URL("../../test/fixtures/tooling/ts-035c/parse-only-review.json", import.meta.url),
    ),
).results.find((r) => r.action === "parse-only");
const copy = () => structuredClone(original);
test("shared runtime vocabulary cannot be extended by a caller", () => {
    assert.throws(() => runtimeCodes.push("runtime.unknown"), TypeError);
});
test("resource guard vocabulary and phase matrix stay closed", () => {
    assert.deepEqual(guards, {
        "source-units": "sourceUnits",
        "parse-depth": "parseDepth",
        steps: "steps",
        calls: "calls",
        "evaluation-depth": "evaluationDepth",
    });
    assert.ok(Object.isFrozen(guards));
    for (const [code, allowed] of [
        ["source-units", ["parse", "body"]],
        ["parse-depth", ["parse", "body"]],
        ["steps", ["instantiation", "body"]],
        ["calls", ["instantiation", "body"]],
        ["evaluation-depth", ["instantiation", "body"]],
        ["unknown", []],
    ]) {
        for (const phase of ["parse", "instantiation", "body", "unknown"]) {
            assert.equal(guardPhaseAllowed(code, phase), allowed.includes(phase));
        }
    }
});
function rebind(r) {
    const b = r.binding;
    b.requestSha256 = createHash("sha256")
        .update(
            JSON.stringify({
                requestVersion: 2,
                nonce: b.nonce,
                mode: b.mode,
                variant: b.variant,
                units: b.units,
                realms: b.realms,
                limits: b.limits,
                preflightId: b.preflightId,
                action: b.action,
            }),
        )
        .digest("hex");
    r.child.requestSha256 = b.requestSha256;
    r.envelope.inputs.requestSha256 = b.requestSha256;
}
function sync(r) {
    const c = r.child;
    r.envelope.observation = c.result;
    for (const k of [
        "operation",
        "source",
        "testBodyEvaluated",
        "harnessValidated",
        "preflightId",
        "completedUnits",
        "inspection",
    ]) {
        r.envelope.evidence[k] = c[k];
    }
    r.envelope.evidence.stage = c.operation.stage;
}
function accept(r) {
    sync(r);
    assert.deepEqual(
        parseScriptDriverResult(Buffer.from(JSON.stringify(r.child)), r.binding),
        r.child,
    );
    assert.deepEqual(parseScriptEnvelope(JSON.stringify(r.envelope), r.binding), r.envelope);
}
function reject(r) {
    sync(r);
    assert.throws(() => parseScriptDriverResult(Buffer.from(JSON.stringify(r.child)), r.binding));
    assert.throws(() => parseScriptEnvelope(JSON.stringify(r.envelope), r.binding));
}
test("approved closure: parse-only harness secondary steps/calls/unsupported retain original", () => {
    for (const result of [
        { kind: "resource-limit", guardCode: "steps", count: 100001, limit: 100000 },
        { kind: "resource-limit", guardCode: "calls", count: 64, limit: 64 },
        { kind: "unsupported-operation", phase: "runtime", capabilityCode: "runtime.map-species" },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.splice-species",
        },
        { kind: "unsupported-operation", phase: "runtime", capabilityCode: "runtime.json-reviver" },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.slice-species",
        },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.concat-species",
        },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.filter-species",
        },
        { kind: "unsupported-operation", phase: "runtime", capabilityCode: "runtime.flat-species" },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.flatmap-species",
        },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.dynamic-function-source",
        },
        { kind: "unsupported-operation", phase: "runtime", capabilityCode: "runtime.eval-source" },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.regexp-pattern",
        },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.temporal-time-zone",
        },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.weak-symbol-key",
        },
        {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: "runtime.atomics-timeout",
        },
    ]) {
        const r = copy();
        r.child.result = result;
        accept(r);
    }
});
test("approved closure: every forbidden neighbor remains rejected in both boundaries", () => {
    for (const phase of ["body", "instantiation"]) {
        const r = copy();
        r.child.operation = { stage: "test", phase, unitId: "u3", realmId: "test" };
        r.child.inspection.operation = r.child.operation;
        r.child.testBodyEvaluated = phase === "body";
        r.child.completedUnits = ["u0", "u1", "u2"];
        reject(r);
    }
    for (const edit of [
        (r) => {
            r.child.operation.phase = "parse";
            r.child.inspection.operation = r.child.operation;
        },
        (r) => (r.child.operation.stage = "test"),
        (r) => (r.child.inspection.operation.unitId = "u1"),
        (r) => (r.child.completedUnits = ["u1", "u0"]),
        (r) => (r.child.inspection.original.valueKind = "number"),
        (r) => {
            r.binding.variant = "raw";
            r.envelope.identity.variant = "raw";
            rebind(r);
        },
    ]) {
        const r = copy();
        edit(r);
        reject(r);
    }
});
test("approved closure: exactly the reviewed predicates, rules, capabilities and async host additions changed from accepted base", () => {
    const from =
        "need(b.action==='execute' && op.phase!=='parse' && ['resource-limit','unsupported-operation'].includes(o.kind));";
    const to =
        "need((b.action==='execute' || op.stage==='harness') && op.phase!=='parse' && ['resource-limit','unsupported-operation'].includes(o.kind));";
    const ruleFrom = "ruleCode:one(['return-outside-function'])";
    const ruleTo =
        "ruleCode:one(['return-outside-function','duplicate-block-lexical-function','duplicate-strict-parameter','assignment-target','lexical-declaration-statement','numeric-separator','regexp-literal','private-name','async-function-statement','declaration-conflict','restricted-identifier','strict-reserved-identifier','strict-legacy-number','strict-legacy-escape','class-definition','formal-parameters','declaration-statement','expression-syntax','pattern-syntax','token-syntax','grammar-syntax','control-flow'])";
    const runtimeFrom = "'runtime.map-species']",
        runtimeTo =
            "'runtime.map-species','runtime.splice-species','runtime.json-reviver','runtime.slice-species','runtime.concat-species','runtime.filter-species','runtime.flat-species','runtime.flatmap-species','runtime.module-source','runtime.dynamic-function-source','runtime.eval-source','runtime.regexp-pattern','runtime.temporal-time-zone','runtime.weak-symbol-key','runtime.atomics-timeout']";
    const vocabulary = readFileSync(
        new URL("runtime-capability-codes.mjs", import.meta.url),
        "utf8",
    );
    const declaration = vocabulary.replace("export ", "");
    for (const name of ["script-driver-result.mjs", "script-result.mjs"]) {
        const old = execFileSync("git", ["show", "e66876d:typescript/tools/test262/" + name], {
            encoding: "utf8",
        });
        assert.equal(old.split(from).length, 2);
        assert.equal(old.split(ruleFrom).length, 2);
        assert.equal(old.split(runtimeFrom).length, 2);
        const imported = readFileSync(new URL(name, import.meta.url), "utf8");
        const importLine = 'import { runtimeCodes } from "./runtime-capability-codes.mjs";';
        const guardImport =
            'import { guards, guardPhaseAllowed } from "./script-resource-guards.mjs";';
        assert.equal(imported.split(importLine).length, 2);
        assert.equal(imported.split(guardImport).length, 2);
        const syntaxImport = 'import { scriptSyntaxRules } from "./script-syntax-rules.mjs";';
        const syntaxList = readFileSync(
            new URL("script-syntax-rules.mjs", import.meta.url),
            "utf8",
        ).match(/Object\.freeze\((\[[\s\S]*?\])\);/)[1];
        assert.equal(imported.split(syntaxImport).length, 2);
        const actual = imported
                .replace(syntaxImport, "")
                .replace("one(scriptSyntaxRules)", "one(" + syntaxList + ")")
                .replace(importLine, "")
                .replace(guardImport, "")
                .replaceAll("\r\n", "\n"),
            expected = old
                .replace(from, to)
                .replace(ruleFrom, ruleTo)
                .replace(runtimeFrom, runtimeTo)
                .replace(
                    "'lex.character'",
                    "'lex.character','lex.regexp-literal','parse.regexp-pattern'",
                )
                .replace("'number','string'", "'number','bigint','string'")
                .replaceAll("\r\n", "\n");
        const suffix =
            name === "script-result.mjs"
                ? "\n// Construct data only; callers must separately authenticate parent transport.\n// Context and binding have the same trusted-host contract as assertScriptContext.\nexport function composeScriptEnvelope(json,context,binding) {\n  need(arguments.length===3);\n  need(record(context,{identity:identityShape,inputs:inputsShape,expectedNegative:negativeShape,blockers:array(blockerShape)}));\n  const value=decode(json);\n  need(record(value,{identity:identityShape,inputs:inputsShape,evidence:evidenceShape,observation:x=>resultShape(x,true)}));\n  need(value.identity.mode==='conformance');\n  value.classification={status:'host-fault',reasonCode:'protocol',\n    blockers:structuredClone(context.blockers),expectedNegative:structuredClone(context.expectedNegative),\n    observedPhase:null,observedConstructorName:null};\n  checkCore(value,binding);\n  value.classification=classification(value);\n  // Classification adds bytes: enforce the final wire limit as well as draft.\n  return assertScriptContext(parseScriptEnvelope(JSON.stringify(value),binding),context,binding);\n}\n"
                : "";
        const expectedDeclaration = expected.match(/const runtimeCodes\s*=\s*\[[\s\S]*?\];/)[0];
        const frozenDeclaration = expectedDeclaration
            .replace(/=\s*\[/, "=Object.freeze([")
            .replace(/\];$/, "]);");
        assert.deepEqual(sourceStructure(declaration), sourceStructure(frozenDeclaration));
        const guardDeclaration = expected.match(/const guards\s*=\s*\{[\s\S]*?\};/)[0];
        const phaseFrom =
            "need(['source-units','parse-depth'].includes(o.guardCode)===(op.phase==='parse'));";
        assert.equal(expected.split(phaseFrom).length, 2);
        let amended =
            expected
                .replace(expectedDeclaration, "")
                .replace(guardDeclaration, "")
                .replace(phaseFrom, "need(guardPhaseAllowed(o.guardCode,op.phase));") + suffix;
        if (name === "script-driver-result.mjs") {
            amended = moduleDriverContract(asyncHostContract(amended));
        }
        assert.deepEqual(sourceStructure(actual), sourceStructure(amended));
        assert.equal(
            createHash("sha256").update(suffix).digest("hex"),
            name === "script-result.mjs"
                ? "d69953c1270d1c511b48f2aa1246ad2705ad55d136ebf80767f130975e8b899f"
                : "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        );
    }
});
