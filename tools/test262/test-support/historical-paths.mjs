import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Map the one relocated input after validating a historical policy's original hashes.
export function currentManifestPath(path) {
    if (path === "fixtures/assistance/test262-starter-corpus/manifest.json") {
        return "test/fixtures/test262-selection/manifest.json";
    }
    return path;
}

function hash(bytes) {
    return createHash("sha256").update(bytes).digest("hex");
}

function inputPath(path) {
    if (path === "@node") {
        return process.execPath;
    }
    if (path.startsWith("@yaml/")) {
        return "node_modules/yaml/" + path.slice(6);
    }
    return path;
}

// Callers validate the original closure before migrating a copy. The runtime
// identity travels with the executable digest, independently of planner output.
export function refreshPolicyInputs(policy) {
    assert.equal(policy.host, "v26.13.0");
    assert.equal(policy.platform, "win32/x64");
    policy.host = process.version;
    policy.platform = process.platform + "/" + process.arch;
    for (const file of policy.files) {
        file.path = currentManifestPath(file.path);
        file.sha256 = hash(readFileSync(inputPath(file.path)));
    }
    policy.files.sort((a, b) => {
        if (a.path < b.path) {
            return -1;
        }
        if (a.path > b.path) {
            return 1;
        }
        return 0;
    });
    policy.closureSha256 = hash(JSON.stringify(policy.files));
}
