import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareIcu4xInputs } from "./icu4x-inputs.mjs";
import { checkedCommand, sha256 } from "./native-release-support.mjs";
import { linkerEnvironment } from "./native-linker.mjs";
import { scriptcPath } from "./scriptc-path.mjs";

function callback(id) {
    return {
        callback: {
            id,
            params: ["string", { context: id }],
            returns: "void",
            lifetime: "call",
        },
    };
}

export function ffiManifest(directory) {
    return {
        ffi_format: 3,
        functions: [
            {
                name: "riftIcuLocale",
                symbol: "rift_icu_locale",
                params: ["string", "i32", callback("locale"), { context: "locale" }],
                returns: "i32",
            },
            {
                name: "riftIcuCalendar",
                symbol: "rift_icu_calendar",
                params: ["i32", "i32", "i32", callback("calendar"), { context: "calendar" }],
                returns: "i32",
            },
            {
                name: "riftIcuCalendarFields",
                symbol: "rift_icu_calendar_fields",
                params: ["i32", "i32", "i32", "i32", callback("fields"), { context: "fields" }],
                returns: "i32",
            },
        ],
        libraries: ["bridge.o", "calendar.o", "icu4x.lib"].map((name) => join(directory, name)),
        system_libraries:
            process.platform === "win32"
                ? ["advapi32", "bcrypt", "ntdll", "userenv", "ws2_32"]
                : [],
    };
}

// A library version alone cannot distinguish two revisions of Rift's C ABI.
export async function icu4xSourceHashes(root) {
    const hashes = {};
    for (const name of ["source.json", "bridge.c", "calendar.c", "addon.c"]) {
        hashes[name] = sha256(await readFile(join(root, "toolchain/icu4x", name)));
    }
    return hashes;
}

export async function buildIcu4x(root) {
    const sources = await icu4xSourceHashes(root);
    const inputs = await prepareIcu4xInputs(root);
    const { directory, libraryPath, nodeLibrary, include, nodeInclude } = inputs;
    const { env, zig } = await linkerEnvironment(root, scriptcPath(root));
    env.ZIG_GLOBAL_CACHE_DIR = join(root, "build/zig-cache");
    const bridge = join(directory, "bridge.o");
    const calendar = join(directory, "calendar.o");
    const addon = join(directory, "rift-icu4x.node");
    const ffi = join(directory, "ffi.json");
    const manifest = ffiManifest(directory);
    for (const [name, object] of [
        ["bridge", bridge],
        ["calendar", calendar],
    ]) {
        checkedCommand(
            zig,
            [
                "cc",
                "-c",
                "-O2",
                "-std=c11",
                "-fPIC",
                "-I",
                include,
                join(root, `toolchain/icu4x/${name}.c`),
                "-o",
                object,
            ],
            { cwd: root, env },
        );
    }
    const platformFlags = process.platform === "darwin" ? ["-Wl,-undefined,dynamic_lookup"] : [];
    checkedCommand(
        zig,
        [
            "cc",
            "-shared",
            "-O2",
            "-std=c11",
            "-fPIC",
            "-I",
            nodeInclude,
            join(root, "toolchain/icu4x/addon.c"),
            bridge,
            calendar,
            libraryPath,
            ...(nodeLibrary === null ? [] : [nodeLibrary]),
            ...manifest.system_libraries.map((name) => "-l" + name),
            ...platformFlags,
            "-o",
            addon,
        ],
        { cwd: root, env },
    );
    await writeFile(ffi, JSON.stringify(manifest, null, 2) + "\n");
    const artifacts = [];
    for (const path of [bridge, calendar, addon, ffi, libraryPath]) {
        artifacts.push({ path, sha256: sha256(await readFile(path)) });
    }
    const report = {
        version: 2,
        sources,
        icu4x: inputs.pin.version,
        target: inputs.target,
        zig,
        artifacts,
        ffi,
        addon,
    };
    await writeFile(join(directory, "build.json"), JSON.stringify(report, null, 2) + "\n");
    return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const report = await buildIcu4x(root);
    console.log(`ICU4X ${report.icu4x} built for ${report.target}`);
}
