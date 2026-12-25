import { lstat, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual, parseArgs } from "node:util";
import { mapConcurrent } from "../native-build-runner.mjs";
import { staticBuildVerdict } from "../probe-verdict.mjs";
import { sha256 } from "./input.mjs";
import { readReport } from "./report.mjs";
import { inputStore, planRecord } from "./runner-input.mjs";
import { checkHarness, executeTest, defaultLimits } from "./runner-execute.mjs";
import { checkModuleHarness } from "./runner-module-controls.mjs";
import { summarize } from "./run.mjs";

function positive(text, max, name) {
    const value = Number(text);
    if (!/^\d+$/.test(text) || !Number.isSafeInteger(value) || value < 1 || value > max) {
        throw new Error(`--${name} must be an integer between 1 and ${max}`);
    }
    return value;
}

export function diagnosticOptions(args) {
    const { positionals, values } = parseArgs({
        args,
        allowPositionals: true,
        options: {
            filter: { type: "string", default: "" },
            steps: { type: "string" },
            jobs: { type: "string", default: "1" },
        },
    });
    if (positionals.length !== 1 || !positionals[0] || !values.steps) {
        throw new Error("Usage: diagnose-steps.mjs RUN --steps N [--filter TEXT] [--jobs N]");
    }
    return {
        run: resolve(positionals[0]),
        steps: positive(values.steps, 2147483647, "steps"),
        jobs: positive(values.jobs, 8, "jobs"),
        filter: values.filter,
    };
}

export function stepSelection(index, selection, filter) {
    if (
        selection.version !== 2 ||
        selection.moduleInputsSha256 !== index.moduleInputsSha256 ||
        !Array.isArray(selection.records) ||
        selection.records.length !== index.variants.size
    ) {
        throw new Error("Selection does not match the reported corpus");
    }
    const seen = new Set();
    const selected = [];
    for (const record of selection.records) {
        const key = JSON.stringify([record.path, record.variant]);
        const row = index.variants.get(key);
        if (!row || seen.has(key)) {
            throw new Error("Unexpected or repeated variant " + key);
        }
        seen.add(key);
        for (const field of ["sourceSha256", "async", "negative"]) {
            if (!isDeepStrictEqual(row[field], record[field])) {
                throw new Error(`Changed ${field} in selection for ${key}`);
            }
        }
        if (row.status !== "resource-limit") {
            continue;
        }
        if (typeof row.guardCode !== "string" || !row.guardCode || row.guardCode !== row.reason) {
            throw new Error("Missing or inconsistent guard evidence for " + key);
        }
        if (row.guardCode === "steps" && row.path.includes(filter)) {
            selected.push(record);
        }
    }
    if (!selected.length) {
        throw new Error("No step-limited variants selected");
    }
    return selected;
}

export function verifyPlan(record, prepared) {
    if (
        !prepared ||
        prepared.status ||
        !prepared.inputs?.length ||
        !isDeepStrictEqual(record, planRecord(prepared))
    ) {
        throw new Error(`Changed inputs for ${record.path} (${record.variant})`);
    }
}

// Only run a locally trusted build. Never follow a command path stored in
// report.json, which might have been produced in another checkout.
async function verifyDriver(run, index) {
    const file = join(run, process.platform === "win32" ? "rift-test262.exe" : "rift-test262");
    const build = JSON.parse(await readFile(join(run, "build.json"), "utf8"));
    const verdict = staticBuildVerdict(build);
    if (
        verdict !== "PASS" ||
        build.verdict !== "PASS" ||
        !isDeepStrictEqual(build.icu4x, index.icu4x) ||
        !!index.icu4x !== !!index.policy.intlLocale ||
        !(await lstat(file)).isFile() ||
        sha256(await readFile(file)) !== index.driverSha256
    ) {
        throw new Error("Driver or static build evidence does not match the original run");
    }
    return file;
}

async function prepareRows(store, index, records, signal) {
    const prepared = new Map();
    for (const record of records) {
        signal.throwIfAborted();
        if (!prepared.has(record.path)) {
            prepared.set(record.path, await store.prepare(record.path, index.policy));
        }
    }
    return records.map((record) => {
        const row = prepared.get(record.path).find((item) => item.variant === record.variant);
        verifyPlan(record, row);
        return row;
    });
}

async function runDiagnostics(options, index, plan, directory, signal) {
    const { run, steps, jobs } = options;
    const command = await verifyDriver(run, index);
    // Re-freeze both complete trees, including fixtures and dynamically named
    // modules. Even a previously absent dependency can change a negative test.
    const sources = join(run, "sources/modules");
    const manifest = await readFile(join(sources, "module-inputs.json"));
    if (sha256(manifest) !== index.moduleInputsSha256) {
        throw new Error("Original module manifest changed");
    }
    const store = inputStore(sources, directory);
    const moduleInputs = await store.freezeModules(signal);
    if (
        moduleInputs.sha256 !== index.moduleInputsSha256 ||
        moduleInputs.entries.length !== index.moduleInputFiles
    ) {
        throw new Error("Module snapshot changed since the original run");
    }
    const rows = await prepareRows(store, index, plan.records, signal);
    // Binding hashes use the protocol's field order, even for reserialized reports.
    const limits = { ...defaultLimits, wallMs: index.limits.wallMs, steps };
    const execution = { command, directory, limits, moduleInputs, signal };
    signal.throwIfAborted();
    const controls = [
        ...(await checkHarness(store, execution, plan.asyncRequired)),
        ...(await checkModuleHarness(store, execution)),
    ];
    signal.throwIfAborted();
    if (controls.some((control) => control.status !== "pass")) {
        throw new Error("Diagnostic harness controls failed");
    }
    const results = await mapConcurrent(rows, jobs, async (row) => {
        const { inputs: _inputs, ...identity } = row;
        const { status, reason, observation } = await executeTest(row, execution);
        return { ...identity, status, reason, result: observation?.result };
    });
    return {
        kind: "step-diagnostic",
        originalReportSha256: index.reportSha256,
        driverSha256: index.driverSha256,
        moduleInputsSha256: index.moduleInputsSha256,
        selectionSha256: index.selectionSha256,
        originalLimits: index.limits,
        limits,
        filter: options.filter,
        jobs,
        controlsPassed: controls.length,
        ...summarize(results),
        results,
    };
}

export async function diagnose(options) {
    const index = readReport(join(options.run, "report.json"));
    if (options.steps <= index.limits.steps) {
        throw new Error("The diagnostic step budget must exceed the original limit");
    }
    // Other guard values must be reproducible by this runner and executable.
    if (
        index.limits.wallMs > 2147483647 ||
        !isDeepStrictEqual(index.limits, { ...defaultLimits, wallMs: index.limits.wallMs })
    ) {
        throw new Error("Original limits are incompatible with this runner");
    }
    const bytes = await readFile(join(options.run, "selection.json"));
    if (sha256(bytes) !== index.selectionSha256) {
        throw new Error("Original selection changed");
    }
    const selection = JSON.parse(bytes);
    const records = stepSelection(index, selection, options.filter);
    const asyncRequired = selection.records.some((row) => row.async && !row.status);
    const controller = new AbortController();
    const interrupt = () => controller.abort();
    const directory = await mkdtemp(join(tmpdir(), "rift-step-diagnostic-"));
    process.once("SIGINT", interrupt);
    process.once("SIGTERM", interrupt);
    try {
        return await runDiagnostics(
            options,
            index,
            { records, asyncRequired },
            directory,
            controller.signal,
        );
    } finally {
        process.removeListener("SIGINT", interrupt);
        process.removeListener("SIGTERM", interrupt);
        await rm(directory, { recursive: true, force: true });
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const report = await diagnose(diagnosticOptions(process.argv.slice(2)));
        console.log(JSON.stringify(report, null, 2));
        process.exitCode = report.exitCode;
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}
