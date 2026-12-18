import { guestDriverExpectations } from "./guest-driver-expectations.mjs";

// Standard test drivers share their names with the literal guest expectations.
// The CLI, host drivers and tests with custom fixtures have separate entry points.
export const nativeEntries = [
    ...Object.keys(guestDriverExpectations).map((name) => ["test/" + name + ".ts", name]),
    ["src/cli.ts", "rift"],
    ["test/realms.ts", "realms"],
    ["src/host/observation-driver.ts", "observation-driver"],
    ["test/observation-serialization.ts", "observation-serialization"],
    ["test/return-audit.ts", "return-audit"],
    ["test/number-radix.ts", "number-radix"],
    ["test/script-metadata.ts", "script-metadata"],
    ["test/global-environment.ts", "global-environment"],
    ["test/script-realm-bootstrap.ts", "script-realm-bootstrap"],
    ["test/script-declarations.ts", "script-declarations"],
    ["test/script-global-declarations.ts", "script-global-declarations"],
    ["test/script-record.ts", "script-record"],
    ["test/script-environment.ts", "script-environment"],
    ["test/script-function-materialization.ts", "script-function-materialization"],
    ["test/script-function-setup.ts", "script-function-setup"],
    ["test/property-accessors.ts", "property-accessors"],
    ["test/script-restricted-properties.ts", "script-restricted-properties"],
    ["test/script-execution.ts", "script-execution"],
    ["test/harness-catch.ts", "harness-catch"],
    ["test/harness-switch.ts", "harness-switch"],
    ["test/harness-for-update.ts", "harness-for-update"],
    ["test/harness-nonstrict.ts", "harness-nonstrict"],
    ["test/harness-construct.ts", "harness-construct"],
    ["test/harness-errors-a.ts", "harness-errors-a"],
    ["test/harness-errors-b.ts", "harness-errors-b"],
    ["test/harness-map-default.ts", "harness-map-default"],
    ["test/harness-formatting.ts", "harness-formatting"],
    ["test/harness-bundle.ts", "harness-bundle"],
    ["test/script-observation-serialization.ts", "script-observation-serialization"],
    ["test/script-throw-inspection.ts", "script-throw-inspection"],
    ["src/host/script-observation-driver.ts", "script-observation-driver"],
    ["test/script-observation.ts", "script-observation"],
    ["test/script-strict-rule-audit.ts", "script-strict-rule-audit"],
    ["test/script-strict-rule-dispatch.ts", "script-strict-rule-dispatch"],
    ["test/script-strict-parameter-audit.ts", "script-strict-parameter-audit"],
    ["test/script-strict-parameter-dispatch.ts", "script-strict-parameter-dispatch"],
    ["test/script-assignment-target-audit.ts", "script-assignment-target-audit"],
    ["test/script-assignment-target-dispatch.ts", "script-assignment-target-dispatch"],
    ["test/script-lexical-statement-audit.ts", "script-lexical-statement-audit"],
    ["test/script-lexical-statement-dispatch.ts", "script-lexical-statement-dispatch"],
];

export function validateNativeEntries(entries) {
    if (!Array.isArray(entries) || entries.length === 0) {
        throw new Error("native manifest must contain entries");
    }
    const sources = new Set(),
        names = new Set();
    for (const entry of entries) {
        if (
            !Array.isArray(entry) ||
            entry.length !== 2 ||
            typeof entry[0] !== "string" ||
            typeof entry[1] !== "string"
        ) {
            throw new Error("native entries must be [source, output name] pairs");
        }
        const [source, name] = entry;
        if (!/^(src|test)\/[a-z0-9/-]+\.ts$/.test(source) || !/^[a-z0-9-]+$/.test(name)) {
            throw new Error("invalid native source or output name: " + source);
        }
        if (sources.has(source) || names.has(name)) {
            throw new Error("duplicate native source or output name: " + source);
        }
        sources.add(source);
        names.add(name);
    }
}

export function selectNativeEntries(names) {
    validateNativeEntries(nativeEntries);
    if (names.length === 0) {
        return nativeEntries;
    }
    const available = new Map(nativeEntries.map((entry) => [entry[1], entry]));
    const selected = new Set();
    return names.map((name) => {
        if (selected.has(name)) {
            throw new Error("Duplicate native entry: " + name);
        }
        const entry = available.get(name);
        if (!entry) {
            throw new Error("Unknown native entry: " + name);
        }
        selected.add(name);
        return entry;
    });
}
