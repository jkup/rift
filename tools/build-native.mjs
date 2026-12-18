import { selectNativeEntries } from "./native-entry-manifest.mjs";
import { scriptcPath } from "./scriptc-path.mjs";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { completed, probeVerdict } from "./probe-verdict.mjs";
import { runNativeCommand, mapConcurrent } from "./native-build-runner.mjs";
import { linkerEnvironment } from "./native-linker.mjs";
import { nativeExecutable } from "./native-executable.mjs";
const root = fileURLToPath(new URL("..", import.meta.url));
const names = process.argv.slice(2);
const entries = selectNativeEntries(names);
const scriptc = scriptcPath(root);
const jobs = Number(process.env.RIFT_NATIVE_JOBS ?? 2);
if (!Number.isSafeInteger(jobs) || jobs < 1) {
    throw new Error("RIFT_NATIVE_JOBS must be a positive safe integer");
}
const { env } = await linkerEnvironment(root, scriptc);
mkdirSync(join(root, "build/native"), { recursive: true });
const run = (args) => runNativeCommand(scriptc, args, { cwd: root, env });
const started = Date.now();
const results = await mapConcurrent(entries, jobs, async ([entry, name]) => {
    const build = await run([
        "build",
        entry,
        "--tier",
        "static-only",
        "--no-keep-llvm",
        "-o",
        join(root, nativeExecutable(name)),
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
const report = names.length ? "native-build-focused-results.json" : "native-build-results.json";
writeFileSync(join(root, "build", report), JSON.stringify(results, null, 2));
process.exitCode = results.every((r) => r.verdict === "PASS") ? 0 : 1;
