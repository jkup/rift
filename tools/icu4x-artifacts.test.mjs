import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { verifiedIcu4x, writeIcu4xBindings } from "./icu4x-artifacts.mjs";
import { ffiManifest, icu4xSourceHashes } from "./icu4x-build.mjs";
import { sha256 } from "./native-release-support.mjs";

async function fixture(t) {
    const root = await mkdtemp(join(tmpdir(), "rift locale "));
    t.after(() => rm(root, { recursive: true, force: true }));
    const target = process.platform + "-" + process.arch;
    const directory = join(root, "build/icu4x", target);
    const pin = join(root, "toolchain/icu4x");
    await mkdir(directory, { recursive: true });
    await mkdir(pin, { recursive: true });
    const manifest = ffiManifest(directory);
    const ffi = join(directory, "ffi.json");
    const addon = join(directory, "rift-icu4x.node");
    const artifacts = [];
    for (const path of [ffi, addon, ...manifest.libraries]) {
        const bytes = path === ffi ? JSON.stringify(manifest) : "test artifact";
        await writeFile(path, bytes);
        artifacts.push({ path, sha256: sha256(bytes) });
    }
    const report = { version: 2, target, icu4x: "test", ffi, addon, artifacts };
    const save = () => writeFile(join(directory, "build.json"), JSON.stringify(report));
    await writeFile(
        join(pin, "source.json"),
        JSON.stringify({
            version: report.icu4x,
            libraries: { [target]: { sha256: sha256("test artifact") } },
        }),
    );
    for (const name of ["bridge.c", "calendar.c", "addon.c"]) {
        await writeFile(join(pin, name), name);
    }
    report.sources = await icu4xSourceHashes(root);
    await save();
    return { root, report, save };
}

test("ICU4X profiles select exactly the bindings used by each executable", async (t) => {
    const { root } = await fixture(t);
    const { manifest, directory } = await verifiedIcu4x(root);
    const file = join(directory, "locale.ffi.json");
    const hash = await writeIcu4xBindings(manifest, file, ["riftIcuLocale"]);
    const data = await readFile(file);
    assert.equal(hash, sha256(data));
    const selected = JSON.parse(data);
    assert.deepEqual(
        selected.functions.map((f) => f.name),
        ["riftIcuLocale"],
    );
    assert.deepEqual(selected.libraries, manifest.libraries);
    assert.equal(manifest.functions.length, 3);
    await assert.rejects(writeIcu4xBindings(manifest, file, ["missing"]), /Missing ICU4X binding/);
    assert.deepEqual(await readFile(file), data);
});

test("ICU4X build evidence must cover the actual bridge and match the platform", async (t) => {
    const { root, report, save } = await fixture(t);
    const target = report.target;
    report.target = "another-platform";
    await save();
    await assert.rejects(verifiedIcu4x(root), /Incompatible ICU4X/);
    report.target = target;
    await save();
    await writeFile(report.addon, "different bytes");
    await assert.rejects(verifiedIcu4x(root), /artifact changed/);
    report.artifacts = [];
    await save();
    await assert.rejects(verifiedIcu4x(root), /Incompatible ICU4X/);
});

test("a locally consistent build still has to match the pinned release", async (t) => {
    const { root, report, save } = await fixture(t);
    const library = report.artifacts.find((item) => item.path.endsWith("icu4x.lib"));
    await writeFile(library.path, "other version");
    library.sha256 = sha256("other version");
    await save();
    await assert.rejects(verifiedIcu4x(root), /pinned release/);
});

test("an altered FFI declaration cannot be used as an entry point", async (t) => {
    const { root, report, save } = await fixture(t);
    const changed = JSON.parse(await readFile(report.ffi));
    changed.functions[0].params = [];
    const text = JSON.stringify(changed);
    await writeFile(report.ffi, text);
    report.artifacts.find((item) => item.path === report.ffi).sha256 = sha256(text);
    await save();
    await assert.rejects(verifiedIcu4x(root), /Unexpected ICU4X FFI declarations/);
});

test("missing ICU4X setup includes an actionable diagnostic", async (t) => {
    const { root, report } = await fixture(t);
    await rm(join(root, "build/icu4x", report.target, "build.json"));
    await assert.rejects(verifiedIcu4x(root), /npm run setup:icu4x/);
});

test("old or stale ICU4X builds require a fresh setup even when the library version matches", async (t) => {
    const { root, report, save } = await fixture(t);
    report.version = 1;
    await save();
    await assert.rejects(verifiedIcu4x(root), /Incompatible ICU4X/);
    report.version = 2;
    await save();
    for (const name of ["bridge.c", "calendar.c", "addon.c", "source.json"]) {
        const path = join(root, "toolchain/icu4x", name);
        const original = await readFile(path, "utf8");
        await writeFile(path, original + "\n");
        await assert.rejects(verifiedIcu4x(root), /sources changed.*setup:icu4x/);
        await writeFile(path, original);
    }
    assert.equal((await verifiedIcu4x(root)).addon, report.addon);
});
