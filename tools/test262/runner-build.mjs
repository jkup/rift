import { join } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { scriptcPath } from "../scriptc-path.mjs";
import { runNativeCommand } from "../native-build-runner.mjs";
import { probeVerdict } from "../probe-verdict.mjs";
import { linkerEnvironment } from "../native-linker.mjs";
import { sha256 } from "./input.mjs";

export async function buildDriver(root, directory) {
    const compiler = scriptcPath(root);
    const { env, zig } = await linkerEnvironment(root, compiler);
    const command = join(
        directory,
        process.platform === "win32" ? "rift-test262.exe" : "rift-test262",
    );
    const entry = "src/host/script-observation-driver.ts";
    const started = performance.now();
    const build = await runNativeCommand(
        compiler,
        ["build", entry, "--tier", "static-only", "--no-keep-llvm", "-o", command],
        { cwd: root, env, windowsHide: true },
    );
    const coverage = await runNativeCommand(compiler, ["coverage", entry], {
        cwd: root,
        env,
        windowsHide: true,
    });
    return recordDriverBuild(directory, command, {
        compiler,
        zig,
        entry,
        build,
        coverage,
        elapsedMs: performance.now() - started,
    });
}

// Always retain compiler diagnostics, even when there is no usable executable.
export async function recordDriverBuild(directory, command, details) {
    const success = { status: 0, signal: null, error: null, stdout: "" };
    const verdict = probeVerdict({
        build: details.build,
        coverage: details.coverage,
        node: success,
        native: success,
    });
    const report = { ...details, verdict };
    await writeFile(join(directory, "build.json"), JSON.stringify(report, null, 2));
    if (verdict !== "PASS") {
        throw new Error(`Native ${verdict}; see ${join(directory, "build.json")}`);
    }
    return { command, sha256: sha256(await readFile(command)), elapsedMs: report.elapsedMs };
}
