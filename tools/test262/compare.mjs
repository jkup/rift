import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual as equal } from "node:util";
import { summarize } from "./run.mjs";
import { defaultLimits } from "./runner-execute.mjs";

const digest = (value) => typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
const positive = (value) => Number.isSafeInteger(value) && value > 0;
const statuses = new Set([
    "pass",
    "fail",
    "skip",
    "unsupported",
    "resource-limit",
    "timeout",
    "output-limit",
    "crash",
    "cancelled",
    "input-error",
    "harness-error",
]);

function validateResult(row) {
    if (
        typeof row.path !== "string" ||
        !row.path.startsWith("test/") ||
        !statuses.has(row.status)
    ) {
        throw new Error("Invalid test path or status");
    }
    if (row.variant === null && row.status === "input-error") {
        return;
    }
    if (
        !["strict", "non-strict", "raw", "module"].includes(row.variant) ||
        !digest(row.sourceSha256) ||
        typeof row.async !== "boolean" ||
        (row.negative !== null &&
            (!["parse", "resolution", "runtime"].includes(row.negative?.phase) ||
                typeof row.negative.type !== "string"))
    ) {
        throw new Error(`Invalid variant identity for ${row.path}`);
    }
}

function indexReport(report) {
    const { results, policy, limits, moduleInputsSha256, moduleInputFiles, selectionSha256 } =
        report;
    const { discoveredFiles, selectedFiles, knownVariants, unknownVariantFiles } = report;
    const filter = report.config?.filter;
    if (report.version !== 1 || !Array.isArray(results) || !results.length) {
        throw new Error("Expected a version 1 Test262 report with results");
    }
    if (!digest(moduleInputsSha256) || !positive(moduleInputFiles) || !digest(selectionSha256)) {
        throw new Error("Missing or invalid module snapshot or selection digest");
    }
    if (!Object.keys(defaultLimits).every((key) => positive(limits?.[key]))) {
        throw new Error("Missing or invalid execution limits");
    }
    if (
        !policy?.features ||
        typeof policy.features !== "object" ||
        Array.isArray(policy.features)
    ) {
        throw new Error("Missing or invalid feature policy");
    }
    const variants = new Map();
    const paths = new Map();
    for (const row of results) {
        validateResult(row);
        const { path, variant, sourceSha256, async, negative, status } = row;
        const key = JSON.stringify([path, variant]);
        if (variants.has(key)) {
            throw new Error(`Duplicate variant ${key}`);
        }
        if (paths.has(path) && (variant === null || paths.get(path) === null)) {
            throw new Error(`Both known and unknown variants for ${path}`);
        }
        paths.set(path, variant);
        variants.set(key, { path, variant, sourceSha256, async, negative, status });
    }
    if (
        typeof filter !== "string" ||
        !positive(discoveredFiles) ||
        selectedFiles !== paths.size ||
        selectedFiles > discoveredFiles ||
        (!filter && selectedFiles !== discoveredFiles) ||
        ![...paths.keys()].every((path) => path.includes(filter))
    ) {
        throw new Error("File counts or filter disagree with results");
    }
    for (const [key, value] of Object.entries(summarize(results))) {
        if (!equal(report[key], value)) {
            throw new Error(`Reported ${key} disagrees with results`);
        }
    }
    return {
        scope: { filter, discoveredFiles, selectedFiles, knownVariants, unknownVariantFiles },
        moduleInputsSha256,
        moduleInputFiles,
        selectionSha256,
        limits,
        policy,
        counts: report.counts,
        variants,
    };
}

// A full report includes the driver observation for every attempted variant.
// Retain only comparison fields before reading the next file.
function readReport(file) {
    try {
        return indexReport(JSON.parse(readFileSync(file, "utf8")));
    } catch (error) {
        throw new Error(`${file}: ${error.message}`);
    }
}

export function compareReports(beforeFile, afterFile) {
    const before = readReport(beforeFile);
    const after = readReport(afterFile);
    for (const key of ["scope", "moduleInputsSha256", "moduleInputFiles", "limits"]) {
        if (!equal(before[key], after[key])) {
            throw new Error(
                `Cannot compare reports with different ${key}: ` +
                    `${JSON.stringify(before[key])} vs ${JSON.stringify(after[key])}`,
            );
        }
    }
    const transitions = {};
    const regressions = [];
    const newPasses = [];
    const newSkips = [];
    for (const [key, row] of before.variants) {
        const next = after.variants.get(key);
        if (!next) {
            throw new Error(`Missing variant ${key} in second report`);
        }
        for (const field of ["sourceSha256", "async", "negative"]) {
            if (!equal(row[field], next[field])) {
                throw new Error(`Changed ${field} for ${key}`);
            }
        }
        const from = row.status;
        const to = next.status;
        const transition = `${from} -> ${to}`;
        transitions[transition] = (transitions[transition] ?? 0) + 1;
        if (from === to) {
            continue;
        }
        const change = { path: row.path, variant: row.variant, from, to };
        if (from === "pass") {
            regressions.push(change);
        }
        if (to === "pass") {
            newPasses.push(change);
        }
        if (to === "skip") {
            newSkips.push(change);
        }
    }
    // The selection digest includes planned skips, so a policy change can alter
    // it even when all test identities and the complete frozen corpus match.
    return {
        ...before.scope,
        selectionChanged: before.selectionSha256 !== after.selectionSha256,
        policyChange: equal(before.policy, after.policy)
            ? null
            : { before: before.policy, after: after.policy },
        before: before.counts,
        after: after.counts,
        passDelta: (after.counts.pass ?? 0) - (before.counts.pass ?? 0),
        transitions,
        regressions,
        newPasses,
        newSkips,
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        if (process.argv.length !== 4) {
            throw new Error(
                "Usage: node tools/test262/compare.mjs BEFORE/report.json AFTER/report.json",
            );
        }
        const result = compareReports(process.argv[2], process.argv[3]);
        console.log(JSON.stringify(result, null, 2));
        process.exitCode = Number(result.regressions.length > 0 || result.newSkips.length > 0);
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}
