import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

// Exact amendments already implemented by 14e9b335 (async completion) and
// 5032f499 (Test262 host registrations). Keep the original closed-code comparison;
// these changes apply only to the driver decoder, never the envelope decoder.
export function asyncHostContract(source) {
    const changes = [
        [
            "action:one(['parse-only','execute'])",
            "action:one(['parse-only','execute','execute-async'])",
        ],
        [
            "need(b.units.length>0",
            "need(b.action!=='execute-async' || b.mode==='script-observation');\n  need(b.units.length>0",
        ],
        [
            "const fields={normal:{},throw:",
            "const fields={normal:{},'async-failure':{reasonCode:one(['missing-completion','duplicate-completion','reported-failure','job-throw'])},throw:",
        ],
        [
            "if (o.kind==='normal')",
            "if (o.kind==='normal' || (o.kind==='async-failure' && o.reasonCode!=='job-throw'))",
        ],
        [
            "if (op.phase==='parse') {",
            "if (o.kind==='async-failure') need(b.action==='execute-async' && op.stage==='test' && op.phase==='body' && v.inspection===null);\n  if (op.phase==='parse') {",
        ],
        [
            "(b.action==='execute' || op.stage==='harness')",
            "(b.action!=='parse-only' || op.stage==='harness')",
        ],
        ["function decode(json)", "function decode(json,maximum=65536)"],
        ["need(json.length<=65536)", "need(json.length<=maximum)"],
        ["Buffer.byteLength(json,'utf8')<=65536", "Buffer.byteLength(json,'utf8')<=maximum"],
        [
            "function parseScriptDriverResult(bytes,binding)",
            "function parseScriptDriverResult(bytes,binding,test262=false)",
        ],
        [
            "const v=decode(bytes);",
            "const v=decode(bytes,test262?binding.limits.outputBytes:65536);\n  const fields=test262?{host:host=>registerHost(host,s,binding,v.operation)}:{};",
        ],
        ["record(v,{driverVersion:", "record(v,{...fields,driverVersion:"],
    ];
    for (const [before, after] of changes) {
        assert.equal(source.split(before).length, 2, "reviewed contract amendment: " + before);
        source = source.replace(before, after);
    }
    const committed = execFileSync(
        "git",
        ["show", "5032f499aff6ee0b0e5010bab7673f2a0a543440:tools/test262/script-driver-result.mjs"],
        { encoding: "utf8" },
    );
    const marker = "function registerHost(host, state, binding, operation)";
    assert.equal(committed.split(marker).length, 2);
    return source + "\n" + committed.slice(committed.indexOf(marker));
}
