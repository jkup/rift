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

// Module execution adds a digest-bound snapshot only to the Test262 route.
// Keep each changed predicate explicit; all other syntax must still equal the
// historical decoder plus the earlier reviewed amendments above.
export function moduleDriverContract(source) {
    const changes = [
        [
            "need(guardPhaseAllowed(o.guardCode,op.phase));",
            "need(guardPhaseAllowed(o.guardCode,op.phase) || moduleParsingLimit(b,op,o.guardCode));",
        ],
        [
            "function bindingState(b) {",
            "function bindingState(b,test262) { const moduleInputs=Object.hasOwn(b,'moduleInputsSha256'); need(!moduleInputs || (test262 && b.mode==='script-observation'));",
        ],
        [
            "variant:variants,",
            "variant:moduleInputs?one(['strict','non-strict','raw','module']):variants,",
        ],
        [
            "sources:array(x=>record(x,{unitId:id,transformedText:x=>typeof x==='string'}))",
            "sources:array(x=>record(x,{unitId:id,transformedText:x=>typeof x==='string'})),...(moduleInputs?{moduleInputsSha256:sha}:{})",
        ],
        [
            "action:b.action}",
            "action:b.action,...(moduleInputs?{moduleInputsSha256:b.moduleInputsSha256}:{})}",
        ],
        ["'reported-failure','job-throw'", "'reported-failure','job-throw','pending-module'"],
        [
            "if (o.kind==='async-failure') need(b.action==='execute-async' && op.stage==='test' && op.phase==='body' && v.inspection===null);",
            "if(o.kind==='async-failure'){let permitted=b.action==='execute-async';if(o.reasonCode==='pending-module'){permitted=b.variant==='module' && b.action!=='parse-only';}else if(o.reasonCode==='job-throw' && b.moduleInputsSha256!==undefined){permitted=b.action!=='parse-only';}need(permitted && op.stage==='test' && op.phase==='body' && v.inspection===null);}",
        ],
        [
            "function parseScriptDriverResult(bytes,binding,test262=false)",
            "function parseScriptDriverResult(bytes,binding,test262=false,moduleInputs=null)",
        ],
        [
            "const s=bindingState(binding);",
            "const s=bindingState(binding,test262);need(binding.moduleInputsSha256===undefined?moduleInputs===null:moduleInputs!==null && moduleInputs.sha256===binding.moduleInputsSha256);",
        ],
        [
            "registerHost(host,s,binding,v.operation)",
            "registerHost(host,s,binding,v.operation,moduleInputs)",
        ],
        [
            "function registerHost(host, state, binding, operation)",
            "function registerHost(host, state, binding, operation, moduleInputs)",
        ],
        [
            "record(host, {",
            "record(host, {...(moduleInputs!==null && Object.hasOwn(host,'byteModules')?{byteModules:array(entry=>record(entry,{modulePath:str,sha256:nullable(sha)}) && moduleInputs.matchesDigest(entry.modulePath,entry.sha256))}:{}),",
        ],
        [
            "                    parent: siteShape,",
            "                    parent: siteShape,\n...(Object.hasOwn(entry,'modulePath')?{modulePath:str}:{}),",
        ],
        [
            "    for (const entry of host.sources) {",
            "    for (const entry of host.sources) { const imported=Object.hasOwn(entry,'modulePath');need(!imported || (moduleInputs!==null && moduleInputs.matches(entry.modulePath,entry.text)));need(imported===entry.id.startsWith('module-source'));",
        ],
    ];
    for (const [before, after] of changes) {
        assert.equal(source.split(before).length, 2, "reviewed module amendment: " + before);
        source = source.replace(before, after);
    }
    return (
        source +
        "\nfunction moduleParsingLimit(binding,operation,guardCode){return binding.moduleInputsSha256!==undefined && binding.variant==='module' && operation.stage==='test' && operation.phase==='instantiation' && ['source-units','parse-depth'].includes(guardCode);}"
    );
}
