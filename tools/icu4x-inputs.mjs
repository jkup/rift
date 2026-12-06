import { mkdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { checkedCommand, downloadVerified, nativeTar, sha256 } from "./native-release-support.mjs";

async function cachedDownload(input, destination) {
    try {
        const bytes = await readFile(destination);
        if (sha256(bytes) !== input.sha256) {
            throw new Error(`ICU4X cached download changed: ${destination}`);
        }
        return destination;
    } catch (error) {
        if (error.code !== "ENOENT") {
            throw error;
        }
    }
    await downloadVerified(input.url, destination, input.sha256);
    return destination;
}

function extract(archive, directory, member) {
    // Hash verification precedes extraction. Select only the expected upstream
    // directory; reject traversal even if a future pinned archive contains it.
    const entries = checkedCommand(nativeTar, ["-tf", archive, member]).split(/\r?\n/);
    for (const entry of entries) {
        if (
            !entry.startsWith(member) ||
            entry.startsWith("/") ||
            entry.includes("\\") ||
            entry.includes(":") ||
            entry.split("/").includes("..")
        ) {
            throw new Error(`Unsafe ICU4X archive entry: ${entry}`);
        }
    }
    checkedCommand(nativeTar, ["-xf", archive, "-C", directory, member]);
}

export async function prepareIcu4xInputs(root) {
    const pin = JSON.parse(await readFile(join(root, "toolchain/icu4x/source.json"), "utf8"));
    const target = `${process.platform}-${process.arch}`;
    const library = pin.libraries[target];
    if (library === undefined) {
        throw new Error(`No pinned ICU4X library for ${target}`);
    }
    const directory = resolve(root, "build/icu4x", target);
    const downloads = resolve(root, "build/icu4x/downloads");
    await mkdir(directory, { recursive: true });
    await mkdir(downloads, { recursive: true });
    const archive = await cachedDownload(pin.source, join(downloads, "source.tar.gz"));
    const headers = await cachedDownload(pin.node.headers, join(downloads, "node-headers.tar.gz"));
    const libraryPath = await cachedDownload(library, join(directory, "icu4x.lib"));
    let nodeLibrary = null;
    if (process.platform === "win32") {
        nodeLibrary = await cachedDownload(pin.node.windowsLibrary, join(directory, "node.lib"));
    }
    extract(archive, directory, `${pin.source.prefix}/ffi/capi/bindings/c/`);
    extract(archive, directory, `${pin.source.prefix}/LICENSE`);
    extract(headers, directory, `node-v${pin.node.version}/include/node/`);
    return {
        pin,
        target,
        directory,
        libraryPath,
        nodeLibrary,
        include: join(directory, pin.source.prefix, "ffi/capi/bindings/c"),
        nodeInclude: join(directory, `node-v${pin.node.version}/include/node`),
    };
}
