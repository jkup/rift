import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { guestDriverExpectations } from "./guest-driver-expectations.mjs";
import { scriptHostCases } from "./script-host-cases.mjs";
import { prepareGuestRun, selectGuestDrivers } from "./guest-runner.mjs";
import {
    nativeEntries,
    selectNativeEntries,
    validateNativeEntries,
} from "./native-entry-manifest.mjs";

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
    assert.deepEqual(selectGuestDrivers([]), new Set(["rift", ...drivers]));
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

test("native selection defaults to the entire manifest and resolves only exact names", () => {
    assert.deepEqual(selectNativeEntries([]), nativeEntries);
    assert.deepEqual(selectNativeEntries(["rift"]), [["src/cli.ts", "rift"]]);
    assert.deepEqual(selectNativeEntries(["generator-yield", "observation-driver"]), [
        ["test/generator-yield.ts", "generator-yield"],
        ["src/host/observation-driver.ts", "observation-driver"],
    ]);
    for (const name of ["", "unknown", "--all", "generator", "../rift", "test/array-map.ts"]) {
        assert.throws(() => selectNativeEntries(["rift", name]), /Unknown native entry/);
    }
    assert.throws(() => selectNativeEntries(["rift", "rift"]), /Duplicate native entry/);
});

test("guest selection recognizes CLI, ordinary and custom drivers and isolates focused reports", () => {
    const names = ["rift", "array-map", "realms", "script-realm-bootstrap", "global-environment"];
    for (const lane of ["node", "native"]) {
        const focused = prepareGuestRun(".", lane, names);
        assert.deepEqual(focused.drivers, new Set(names));
        assert.equal(focused.focused, true);
        assert.equal(focused.report, `guest-${lane}-focused-results.json`);
        const full = prepareGuestRun(".", lane, []);
        assert.equal(full.focused, false);
        assert.equal(full.report, `guest-${lane}-results.json`);
    }
});

test("bad guest selections fail before invoking the compiler or executing a partial set", () => {
    for (const [name, reason] of [
        ["observation-driver", /No guest tests/],
        ["generator-typo", /Unknown native entry/],
        ["rift", /Duplicate native entry/],
    ]) {
        assert.throws(() => prepareGuestRun(".", "native", ["--build", "rift", name]), reason);
    }
});
