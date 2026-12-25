import { pathToFileURL } from "node:url";
import { isDeepStrictEqual as equal } from "node:util";
import { readReport } from "./report.mjs";

export function compareReports(beforeFile, afterFile) {
    const before = readReport(beforeFile);
    const after = readReport(afterFile);
    for (const key of ["scope", "moduleInputsSha256", "moduleInputFiles", "limits", "icu4x"]) {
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
