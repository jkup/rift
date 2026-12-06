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
async function testProbe(name, expectedStdout, bindings) {
    const entry = `test/${name}.ts`;
    const binary = join(directory, name + (process.platform === "win32" ? ".exe" : ""));
    // ScriptC rejects FFI entries absent from a program, including unused probes.
    const manifest = JSON.parse(await readFile(report.ffi, "utf8"));
    manifest.functions = manifest.functions.filter((binding) => bindings.includes(binding.name));
    if (manifest.functions.length !== bindings.length) {
        throw new Error(`Missing ICU4X bindings for ${name}`);
    }
    const ffi = join(directory, name + ".ffi.json");
    await writeFile(ffi, JSON.stringify(manifest, null, 2) + "\n");
    const build = await runNativeCommand(
        compiler,
        ["build", entry, "--ffi", ffi, "--tier", "static-only", "--no-keep-llvm", "-o", binary],
        { cwd: root, env },
    );
    const coverage = await runNativeCommand(compiler, ["coverage", entry, "--ffi", ffi], {
        cwd: root,
        env,
    });
    const node = await runNativeCommand(
        process.execPath,
        ["--import", "./tools/icu4x-node.mjs", `build/node/test/${name}.js`],
        { cwd: root },
    );
    const native = build.status === 0 ? await runNativeCommand(binary, [], { cwd: root }) : build;
    const verdict = probeVerdict({ build, coverage, node, native, expectedStdout });
    console.log(`ICU4X ${name}: ${verdict}`);
    if (verdict !== "PASS") {
        console.error({ build, coverage, node, native });
        process.exitCode = 1;
    }
    return { name, expectedStdout, build, coverage, node, native, verdict };
}
const probes = [
    [
        "icu4x-bridge",
        "he-IL\nzh-Hant-TW\nen\n5785/1/1\nICU4X bridge passed\nICU4X locale aliases passed\n",
        ["riftIcuLocale", "riftIcuCalendar"],
    ],
    ["intl-locale", "Intl locale semantics passed\n", ["riftIcuLocale"]],
    ["icu4x-calendar", "ICU4X calendar fields passed\n", ["riftIcuCalendarFields"]],
];
const selection = process.argv[2];
if (
    process.argv.length > 3 ||
    (selection !== undefined && !probes.some(([name]) => name === selection))
) {
    throw new Error("Usage: test-icu4x.mjs [icu4x-bridge|intl-locale|icu4x-calendar]");
}
const results = [];
for (const [name, expected, bindings] of probes) {
    if (selection !== undefined && selection !== name) {
        continue;
    }
    results.push(await testProbe(name, expected, bindings));
}
const destination = selection === undefined ? "validation.json" : selection + "-validation.json";
await writeFile(join(directory, destination), JSON.stringify(results, null, 2) + "\n");
