import { join, dirname, delimiter, resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { checkedCommand, requireZigVersion } from "./native-release-support.mjs";

async function toolchainZigDirectory(compiler) {
    const path = resolve(dirname(compiler), "../rift-toolchain.json");
    let manifest;
    try {
        manifest = JSON.parse(await readFile(path, "utf8"));
    } catch (cause) {
        if (cause.code === "ENOENT") {
            return null;
        }
        throw new Error(`Cannot read toolchain manifest: ${path}`, { cause });
    }
    if (typeof manifest?.zigDirectory !== "string" || !manifest.zigDirectory.trim()) {
        throw new Error(`Invalid Zig directory in toolchain manifest: ${path}`);
    }
    return resolve(dirname(path), manifest.zigDirectory);
}

export async function linkerEnvironment(
    root,
    compiler,
    source = process.env,
    run = checkedCommand,
) {
    const pin = JSON.parse(await readFile(join(root, "toolchain/scriptc/source.json"), "utf8"));
    const directory = await toolchainZigDirectory(compiler);
    const env = { ...source };
    let zig = "zig";
    if (directory !== null) {
        zig = join(directory, process.platform === "win32" ? "zig.exe" : "zig");
        const pathKeys = Object.keys(env).filter((key) =>
            process.platform === "win32" ? key.toUpperCase() === "PATH" : key === "PATH",
        );
        const previousPath = env[pathKeys[0]] ?? "";
        for (const key of pathKeys) {
            delete env[key];
        }
        env.PATH = previousPath ? directory + delimiter + previousPath : directory;
    }
    requireZigVersion(pin.buildDependencies.zig, (_command, args, options) =>
        run(zig, args, { ...options, env }),
    );
    return { env, zig };
}
