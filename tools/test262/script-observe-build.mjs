import { readFile, readdir, lstat, realpath } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "./input.mjs";

const root = fileURLToPath(new URL("../..", import.meta.url));
function requireDirectPath(ok) {
    if (!ok) {
        throw new Error("path-alias");
    }
}
export async function noAlias(path) {
    let p = resolve(path);
    while (true) {
        requireDirectPath(!(await lstat(p)).isSymbolicLink());
        const next = dirname(p);
        if (next === p) {
            break;
        }
        p = next;
    }
    requireDirectPath((await realpath(path)).toLowerCase() === resolve(path).toLowerCase());
}
async function walk(dir, accept = () => true) {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        requireDirectPath(!entry.isSymbolicLink());
        if (entry.isDirectory()) {
            out.push(...(await walk(path, accept)));
        } else if (entry.isFile() && accept(path)) {
            out.push(path);
        }
    }
    return out.sort();
}
async function digestFiles(files) {
    const parts = [];
    const paths = [...new Set(files)].sort();
    // Check every path and byte on each pass. Keep the digest order independent
    // of filesystem scheduling while bounding open files.
    const batchSize = 16;
    for (let i = 0; i < paths.length; i += batchSize) {
        const batch = paths.slice(i, i + batchSize);
        const hashes = await Promise.all(
            batch.map(async (path) => {
                await noAlias(path);
                return [path, sha256(await readFile(path))];
            }),
        );
        parts.push(...hashes);
    }
    return { sha256: sha256(JSON.stringify(parts)), files: parts };
}
export async function closure(lane) {
    const source = await digestFiles([
        ...(await walk(join(root, "src"), (p) => p.endsWith(".ts"))),
        join(root, "test/script-observation.ts"),
        ...(await walk(join(root, "test/fixtures/script-observation"))),
        ...(await walk(join(root, "test/fixtures/harness-bundle"))),
        join(root, "package.json"),
        join(root, "package-lock.json"),
        join(root, "tsconfig.json"),
        join(root, "tools/build-native.mjs"),
        join(root, "tools/native-entry-manifest.mjs"),
        join(root, "tools/native-executable.mjs"),
        join(root, "tools/native-linker.mjs"),
        join(root, "tools/native-build-runner.mjs"),
        join(root, "tools/native-release-support.mjs"),
        join(root, "tools/scriptc-path.mjs"),
        join(root, "toolchain/scriptc/source.json"),
        join(root, "tools/guest-driver-expectations.mjs"),
        join(root, "tools/module-driver-expectations.mjs"),
        join(root, "tools/probe-verdict.mjs"),
    ]);
    const adapter = await digestFiles(
        [
            "script-observe.mjs",
            "script-observe-build.mjs",
            "script-driver-result.mjs",
            "script-result.mjs",
            "script-syntax-rules.mjs",
            "script-resource-guards.mjs",
            "runtime-capability-codes.mjs",
            "input.mjs",
        ]
            .map((p) => join(root, "tools/test262", p))
            .concat([process.execPath], await walk(join(root, "node_modules/yaml"))),
    );
    const suffix = process.platform === "win32" ? ".exe" : "";
    const entry = (name, nodeDir) =>
        lane === "node"
            ? join(root, "build/node", nodeDir, name + ".js")
            : join(root, "build/native", name + suffix);
    const driver = entry("script-observation-driver", "src/host");
    const control = entry("script-observation", "test");
    const built = await digestFiles(
        lane === "node"
            ? [
                  process.execPath,
                  ...(await walk(join(root, "build/node/src"), (p) => p.endsWith(".js"))),
                  control,
              ]
            : [driver, control],
    );
    return {
        source,
        adapter,
        built,
        driver,
        control,
        executable: lane === "node" ? process.execPath : driver,
    };
}
