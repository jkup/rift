import { lstat, realpath } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import project from "../../package.json" with { type: "json" };

// Label newly recorded observations from the same TypeScript pin used by npm ci.
export const observationToolchain = `scriptc-0.4.7/typescript-${project.devDependencies.typescript}`;

export async function noAlias(path) {
    let current = resolve(path);
    while (true) {
        const s = await lstat(current);
        if (s.isSymbolicLink()) {
            throw new Error("path-alias");
        }
        const parent = dirname(current);
        if (parent === current) {
            break;
        }
        current = parent;
    }
    if ((await realpath(path)).toLowerCase() !== resolve(path).toLowerCase()) {
        throw new Error("path-alias");
    }
}
export async function absent(path) {
    try {
        await lstat(path);
    } catch (e) {
        if (e.code === "ENOENT") {
            return;
        }
        throw e;
    }
    throw new Error("preexisting-result");
}
