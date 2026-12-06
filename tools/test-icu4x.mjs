import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { scriptcPath } from "./scriptc-path.mjs";
import { linkerEnvironment } from "./test262/runner-build.mjs";
import { runNativeCommand } from "./native-build-runner.mjs";
import { probeVerdict } from "./probe-verdict.mjs";
import { sha256 } from "./native-release-support.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = join(root, "build/icu4x", `${process.platform}-${process.arch}`);
const report = JSON.parse(await readFile(join(directory, "build.json"), "utf8"));
for (const artifact of report.artifacts) {
    if (sha256(await readFile(artifact.path)) !== artifact.sha256) {
        throw new Error(`ICU4X build artifact changed: ${artifact.path}`);
    }
}
const compiler = scriptcPath(root);
const { env } = await linkerEnvironment(root, compiler);
env.ZIG_GLOBAL_CACHE_DIR = join(root, "build/zig-cache");
const entry = "test/icu4x-bridge.ts";
const binary = join(directory, process.platform === "win32" ? "probe.exe" : "probe");
const build = await runNativeCommand(
    compiler,
    ["build", entry, "--ffi", report.ffi, "--tier", "static-only", "--no-keep-llvm", "-o", binary],
    { cwd: root, env },
);
const coverage = await runNativeCommand(compiler, ["coverage", entry, "--ffi", report.ffi], {
    cwd: root,
    env,
});
const node = await runNativeCommand(
    process.execPath,
    ["--import", "./tools/icu4x-node.mjs", "build/node/test/icu4x-bridge.js"],
    { cwd: root },
);
const native = build.status === 0 ? await runNativeCommand(binary, [], { cwd: root }) : build;
const expectedStdout =
    "he-IL\nzh-Hant-TW\nen\n5785/1/1\nICU4X bridge passed\nICU4X locale aliases passed\n";
const verdict = probeVerdict({ build, coverage, node, native, expectedStdout });
await writeFile(
    join(directory, "validation.json"),
    JSON.stringify({ expectedStdout, build, coverage, node, native, verdict }, null, 2) + "\n",
);
console.log(`ICU4X ${verdict}; ${join(directory, "validation.json")}`);
if (verdict !== "PASS") {
    console.error({ build, coverage, node, native });
    process.exitCode = 1;
}
