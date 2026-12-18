import { nativeEntries as entries, validateNativeEntries } from "./native-entry-manifest.mjs";
import { scriptcPath } from "./scriptc-path.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { completed, probeVerdict } from "./probe-verdict.mjs";
import { runNativeCommand, mapConcurrent } from "./native-build-runner.mjs";
import { requireZigVersion } from "./native-release-support.mjs";
const root = fileURLToPath(new URL("..", import.meta.url));
const scriptc = scriptcPath(root);
const suffix = process.platform === "win32" ? ".exe" : "";
const jobs = Number(process.env.RIFT_NATIVE_JOBS ?? 2);
if (!Number.isSafeInteger(jobs) || jobs < 1) {
    throw new Error("RIFT_NATIVE_JOBS must be a positive safe integer");
}
const pin = JSON.parse(readFileSync(join(root, "toolchain/scriptc/source.json"), "utf8"));
requireZigVersion(pin.buildDependencies.zig);
mkdirSync(join(root, "build/native"), { recursive: true });
const run = (args) => runNativeCommand(scriptc, args, { cwd: root });
validateNativeEntries(entries);
const started = Date.now();
const results = await mapConcurrent(entries, jobs, async ([entry, name]) => {
    const build = await run([
        "build",
        entry,
        "--tier",
        "static-only",
        "--no-keep-llvm",
        "-o",
        join(root, "build/native", name + suffix),
    ]);
    const coverage = await run(["coverage", entry]);
    // Reuse the fail-closed pinned coverage parser. Execution has its own suite.
    const success = { status: 0, signal: null, error: null, stdout: "" };
    const verdict = probeVerdict({ build, coverage, node: success, native: success });
    console.log(`${verdict} ${entry}`);
    if (!completed(build)) {
        console.error(build.stderr);
    }
    if (verdict !== "PASS") {
        console.error(coverage.stdout, coverage.stderr);
    }
    return { entry, compiler: scriptc, build, coverage, verdict };
});
console.log(
    `Native build: ${entries.length} entries, ${Math.min(jobs, entries.length)} workers, ${Date.now() - started}ms`,
);
writeFileSync(join(root, "build/native-build-results.json"), JSON.stringify(results, null, 2));
process.exitCode = results.every((r) => r.verdict === "PASS") ? 0 : 1;
