import { mkdir, readdir, readFile, realpath, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "./input.mjs";

function safeModulePath(path) {
    return (
        typeof path === "string" &&
        /^(test|harness)\//.test(path) &&
        !/[\\:\0]/.test(path) &&
        path.split("/").every((part) => part && part !== "." && part !== "..")
    );
}

async function copyDirectory(corpus, directory, path, entries, signal) {
    await mkdir(join(directory, path));
    const children = await readdir(join(corpus, path), { withFileTypes: true });
    children.sort((left, right) => {
        if (left.name === right.name) {
            return 0;
        }
        return left.name < right.name ? -1 : 1;
    });
    for (const child of children) {
        signal?.throwIfAborted();
        const relative = `${path}/${child.name}`;
        if (!safeModulePath(relative) || child.isSymbolicLink()) {
            throw new Error(`Unsafe module input: ${relative}`);
        }
        if (child.isDirectory()) {
            await copyDirectory(corpus, directory, relative, entries, signal);
        } else if (child.isFile()) {
            const bytes = await readFile(join(corpus, relative));
            await writeFile(join(directory, relative), bytes, { flag: "wx" });
            entries.push(
                Object.freeze({ path: relative, sha256: sha256(bytes), bytes: bytes.length }),
            );
        } else {
            throw new Error(`Unsupported module input: ${relative}`);
        }
    }
}

// Snapshot the whole source tree: computed imports, self imports and JSON cannot
// be discovered reliably by scanning static import declarations. Keep exact bytes
// and relative names, including fixtures and files without a JavaScript extension.
export async function snapshotModuleInputs(corpus, directory, signal) {
    signal?.throwIfAborted();
    const root = await realpath(corpus);
    // A fresh destination prevents stale files from becoming loadable dependencies.
    await mkdir(directory);
    const entries = [];
    for (const prefix of ["harness", "test"]) {
        const parent = await readdir(root, { withFileTypes: true });
        const source = parent.find((entry) => entry.name === prefix);
        if (!source?.isDirectory() || source.isSymbolicLink()) {
            throw new Error(`Invalid module input directory: ${prefix}`);
        }
        await copyDirectory(root, directory, prefix, entries, signal);
    }
    signal?.throwIfAborted();
    const manifest = JSON.stringify({ version: 1, entries });
    await writeFile(join(directory, "module-inputs.json"), manifest, { flag: "wx" });
    const byPath = new Map(entries.map((entry) => [entry.path, entry]));
    return Object.freeze({
        directory,
        sha256: sha256(manifest),
        entries: Object.freeze(entries),
        async read(path) {
            const entry = safeModulePath(path) ? byPath.get(path) : undefined;
            if (entry === undefined) {
                throw new Error(`Unregistered module input: ${path}`);
            }
            const bytes = await readFile(join(directory, path));
            if (bytes.length !== entry.bytes || sha256(bytes) !== entry.sha256) {
                throw new Error(`Module snapshot changed: ${path}`);
            }
            return bytes;
        },
        matches(path, text) {
            const entry = byPath.get(path);
            const bytes = Buffer.from(text, "utf8");
            return (
                entry !== undefined &&
                bytes.length === entry.bytes &&
                sha256(bytes) === entry.sha256
            );
        },
        matchesDigest(path, digest) {
            if (!safeModulePath(path)) {
                return false;
            }
            const entry = byPath.get(path);
            return entry === undefined ? digest === null : digest === entry.sha256;
        },
    });
}
