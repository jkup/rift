import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { ffiManifest, icu4xSourceHashes } from "./icu4x-build.mjs";
import { sha256 } from "./native-release-support.mjs";

// Probes and the Test262 profile must link the same pinned library and bridge.
// Read only the expected files from this checkout's build directory.
export async function verifiedIcu4x(root) {
    const target = process.platform + "-" + process.arch;
    const directory = join(root, "build/icu4x", target);
    const pin = JSON.parse(await readFile(join(root, "toolchain/icu4x/source.json"), "utf8"));
    let report;
    try {
        report = JSON.parse(await readFile(join(directory, "build.json"), "utf8"));
    } catch (cause) {
        throw new Error("Missing or invalid ICU4X build. Run npm run setup:icu4x", { cause });
    }
    const ffi = join(directory, "ffi.json");
    const addon = join(directory, "rift-icu4x.node");
    const manifest = ffiManifest(directory);
    const paths = [ffi, addon, ...manifest.libraries];
    if (
        report?.version !== 2 ||
        report.target !== target ||
        report.icu4x !== pin.version ||
        report.ffi !== ffi ||
        report.addon !== addon ||
        !Array.isArray(report.artifacts) ||
        report.artifacts.length !== paths.length
    ) {
        throw new Error("Incompatible ICU4X build. Run npm run setup:icu4x");
    }
    if (!isDeepStrictEqual(report.sources, await icu4xSourceHashes(root))) {
        throw new Error("ICU4X sources changed. Run npm run setup:icu4x");
    }
    for (const path of paths) {
        const artifact = report.artifacts.find((entry) => entry?.path === path);
        const bytes = await readFile(path);
        if (!artifact || sha256(bytes) !== artifact.sha256) {
            throw new Error("ICU4X build artifact changed: " + path);
        }
        if (path === ffi && !isDeepStrictEqual(JSON.parse(bytes), manifest)) {
            throw new Error("Unexpected ICU4X FFI declarations");
        }
        if (
            path === join(directory, "icu4x.lib") &&
            artifact.sha256 !== pin.libraries[target]?.sha256
        ) {
            throw new Error("ICU4X library does not match the pinned release");
        }
    }
    return { directory, manifest, addon, version: pin.version };
}

// ScriptC rejects declarations unused by an entry point. Filter a fresh copy
// so running one probe cannot remove another probe's bindings.
export async function writeIcu4xBindings(manifest, output, names) {
    const functions = names.map((name) => {
        const binding = manifest.functions.find((entry) => entry.name === name);
        if (!binding) {
            throw new Error("Missing ICU4X binding: " + name);
        }
        return binding;
    });
    const text = JSON.stringify({ ...manifest, functions }, null, 2) + "\n";
    await writeFile(output, text);
    return sha256(Buffer.from(text));
}
