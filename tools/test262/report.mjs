import { readFileSync } from "node:fs";
import { isDeepStrictEqual as equal } from "node:util";
import { sha256 } from "./input.mjs";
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

// Earlier default-profile runs predate the locale option. Both newer switches
// must agree with the binary that ran, even if the filter excludes intl402.
function validateLocaleProfile(report) {
    const configured = report.config?.["intl-locale"];
    const enabled = report.policy.intlLocale;
    const binding = report.build?.icu4x;
    if (
        (configured === undefined || configured === false) &&
        (enabled === undefined || enabled === false) &&
        binding === undefined
    ) {
        return;
    }
    if (
        configured !== true ||
        enabled !== true ||
        typeof binding?.version !== "string" ||
        !binding.version.trim() ||
        !digest(binding.ffiSha256)
    ) {
        throw new Error("Inconsistent locale profile or missing ICU4X build evidence");
    }
}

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
    validateLocaleProfile(report);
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
        variants.set(key, {
            path,
            variant,
            sourceSha256,
            async,
            negative,
            status,
            reason: row.reason,
            guardCode: row.observation?.result?.guardCode,
        });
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
// Keep only metadata and per-variant identities, outcomes and reasons.
export function readReport(file) {
    try {
        const bytes = readFileSync(file);
        const report = JSON.parse(bytes.toString("utf8"));
        return {
            ...indexReport(report),
            reportSha256: sha256(bytes),
            driverSha256: report.build?.sha256,
            ...(report.build?.icu4x ? { icu4x: report.build.icu4x } : {}),
            jobs: report.config.jobs,
            timing: report.timing,
            exitCode: report.exitCode,
        };
    } catch (error) {
        throw new Error(`${file}: ${error.message}`);
    }
}
