import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { guestDriverExpectations } from "./guest-driver-expectations.mjs";
import { scriptHostCases } from "./script-host-cases.mjs";
import { nativeEntries, validateNativeEntries } from "./native-entry-manifest.mjs";

test("the native build covers every guest driver and host entry point", () => {
    validateNativeEntries(nativeEntries);
    const sources = new Map();
    for (const [source, name] of nativeEntries) {
        assert.ok(statSync(new URL("../" + source, import.meta.url)).isFile(), source);
        sources.set(name, source);
    }
    const drivers = new Set([
        ...Object.keys(guestDriverExpectations),
        ...scriptHostCases.map(({ driver }) => driver),
        "realms",
        "script-realm-bootstrap",
    ]);
    for (const driver of drivers) {
        assert.equal(sources.get(driver), "test/" + driver + ".ts", driver);
    }
    assert.equal(sources.get("rift"), "src/cli.ts");
    for (const driver of ["observation-driver", "script-observation-driver"]) {
        assert.equal(sources.get(driver), "src/host/" + driver + ".ts");
    }
});

test("native manifest accepts distinct source and output pairs", () => {
    validateNativeEntries([
        ["src/cli.ts", "rift"],
        ["test/bigint-values.ts", "bigint-values"],
    ]);
});
test("native manifest rejects silently omitted sources and unsafe outputs", () => {
    for (const entries of [
        [],
        [["test/a.ts", "test/b.ts", "a"]],
        [["test/a.ts"]],
        [["test/a.ts", "test/b.ts"]],
        [["../a.ts", "a"]],
        [["test/a.ts", null]],
    ]) {
        assert.throws(() => validateNativeEntries(entries));
    }
});
test("native manifest rejects duplicate builds and overwritten executables", () => {
    assert.throws(() =>
        validateNativeEntries([
            ["test/a.ts", "a"],
            ["test/a.ts", "b"],
        ]),
    );
    assert.throws(() =>
        validateNativeEntries([
            ["test/a.ts", "a"],
            ["test/b.ts", "a"],
        ]),
    );
});
