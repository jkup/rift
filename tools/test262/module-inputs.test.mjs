import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile, readFile, symlink } from "node:fs/promises";
import { resolve, join } from "node:path";
import { snapshotModuleInputs } from "./module-inputs.mjs";
import { sha256 } from "./input.mjs";
import { inputStore } from "./runner-input.mjs";

const scratch = resolve("build/module-input-tests");
await mkdir(scratch, { recursive: true });

async function fixture() {
    const root = await mkdtemp(join(scratch, "case-"));
    const corpus = join(root, "corpus");
    await mkdir(join(corpus, "test", "nested"), { recursive: true });
    await mkdir(join(corpus, "harness"));
    return { root, corpus, directory: join(root, "snapshot") };
}

test("module snapshots retain bytes, computed targets, self imports and non-JS fixtures", async () => {
    const { corpus, directory } = await fixture();
    const files = new Map([
        [
            "test/main.js",
            Buffer.from("import('./nested/' + 'dep_FIXTURE.js'); import('./main.js');"),
        ],
        ["test/nested/dep_FIXTURE.js", Buffer.from("\ufeffexport const value = 1;\r\n")],
        ["test/data.json", Buffer.from('{"value":-0}')],
        ["test/extensionless", Buffer.from("export default 7")],
        ["test/binary.bin", Buffer.from([0xff, 0, 0x80])],
        ["harness/assert.js", Buffer.from("var assert = function () {};")],
    ]);
    for (const [path, bytes] of files) {
        await writeFile(join(corpus, path), bytes);
    }
    const snapshot = await snapshotModuleInputs(corpus, directory);
    assert.equal(snapshot.entries.length, files.size);
    assert.equal(snapshot.sha256, sha256(await readFile(join(directory, "module-inputs.json"))));
    assert.ok(Object.isFrozen(snapshot.entries) && snapshot.entries.every(Object.isFrozen));
    for (const [path, bytes] of files) {
        await writeFile(join(corpus, path), "changed after snapshot");
        assert.deepEqual(await snapshot.read(path), bytes);
        assert.equal(snapshot.matches(path, bytes.toString("utf8")), !path.endsWith(".bin"));
        assert.equal(snapshot.matches(path, "changed after snapshot"), false);
    }
    await writeFile(join(corpus, "test", "later.js"), "export default 2");
    await assert.rejects(snapshot.read("test/later.js"), /Unregistered module input/);
    assert.equal(snapshot.matches("test/later.js", "export default 2"), false);
    for (const path of [
        "../corpus/test/main.js",
        "test/../main.js",
        "test\\main.js",
        "C:/test/main.js",
        "test//main.js",
    ]) {
        await assert.rejects(snapshot.read(path), /Unregistered module input/);
    }
    await writeFile(join(directory, "test/main.js"), "tampered snapshot");
    await assert.rejects(snapshot.read("test/main.js"), /Module snapshot changed/);
    await assert.rejects(snapshotModuleInputs(corpus, directory), { code: "EEXIST" });
});

test("an interrupted snapshot never publishes a partial module manifest", async () => {
    const { corpus, directory } = await fixture();
    const controller = new AbortController();
    const pending = snapshotModuleInputs(corpus, directory, controller.signal);
    controller.abort();
    await assert.rejects(pending, { name: "AbortError" });
    await assert.rejects(readFile(join(directory, "module-inputs.json")), { code: "ENOENT" });
});

test("module manifest identity is deterministic and includes otherwise unselected fixtures", async () => {
    const { root, corpus, directory } = await fixture();
    await writeFile(join(corpus, "test/z_FIXTURE.js"), "export default 1");
    await writeFile(join(corpus, "test/a.js"), "import('./z_FIXTURE.js')");
    const first = await snapshotModuleInputs(corpus, directory);
    const second = await snapshotModuleInputs(corpus, join(root, "second"));
    assert.equal(first.sha256, second.sha256);
    await writeFile(join(corpus, "test/z_FIXTURE.js"), "export default 2");
    const changed = await snapshotModuleInputs(corpus, join(root, "changed"));
    assert.notEqual(first.sha256, changed.sha256);
});

test("entry tests and harness sources share the frozen module snapshot", async () => {
    const { root, corpus } = await fixture();
    const directory = join(root, "sources");
    await mkdir(directory);
    const source = "/*---\ndescription: frozen inputs\nflags: [raw]\n---*/\nvar original = true;";
    await writeFile(join(corpus, "test/main.js"), source);
    await writeFile(join(corpus, "harness/helper.js"), "var helper = 1;");
    const store = inputStore(corpus, directory);
    const modules = await store.freezeModules();
    await writeFile(join(corpus, "test/main.js"), "changed");
    await writeFile(join(corpus, "harness/helper.js"), "changed");
    const [row] = await store.prepare("test/main.js", { features: {} });
    assert.equal(row.status, undefined, JSON.stringify(row));
    assert.equal(row.inputs[0].text, source);
    assert.equal(modules.matches(row.path, row.inputs[0].text), true);
    assert.equal((await store.include("helper.js")).text, "var helper = 1;");
    assert.equal(await store.freezeModules(), modules);
    const late = inputStore(corpus, directory);
    await late.prepare("test/main.js", { features: {} });
    assert.throws(() => late.freezeModules(), /before preparing any source/);
});

test("module snapshot traversal rejects linked source directories", async () => {
    const { root, corpus, directory } = await fixture();
    const outside = join(root, "outside");
    await mkdir(outside);
    await writeFile(join(outside, "hidden.js"), "export default 1");
    await symlink(
        outside,
        join(corpus, "test", "linked"),
        process.platform === "win32" ? "junction" : "dir",
    );
    await assert.rejects(snapshotModuleInputs(corpus, directory), /Unsafe module input/);
});
