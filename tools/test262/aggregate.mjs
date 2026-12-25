import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { readReport } from "./report.mjs";

// Only language expressions and statements need the third directory to
// distinguish features. A test directly in an area belongs to that area.
function area(path) {
    const directories = path.split("/").slice(1, -1);
    const [section, topic] = directories;
    const detailed = section === "language" && (topic === "expressions" || topic === "statements");
    return directories.slice(0, detailed ? 3 : 2).join("/") || "(root)";
}

function count(map, key) {
    map.set(key, (map.get(key) ?? 0) + 1);
}

function record(table, name, status) {
    let row = table.get(name);
    if (!row) {
        row = { area: name, total: 0, counts: {} };
        table.set(name, row);
    }
    row.total++;
    row.counts[status] = (row.counts[status] ?? 0) + 1;
}

function sorted(table) {
    return [...table.values()].sort((a, b) => a.area.localeCompare(b.area, "en"));
}

// Run provenance such as the checkout revision and environment must come
// from the original run. Do not infer them from a later machine or checkout.
export function aggregateReport(path) {
    const { scope, variants, ...details } = readReport(path);
    const skips = new Map();
    const sections = new Map();
    const groups = new Map();
    for (const row of variants.values()) {
        if (row.status === "skip") {
            if (typeof row.reason !== "string" || !row.reason.trim()) {
                throw new Error("Missing skip reason for " + row.path);
            }
            count(skips, row.reason);
        }
        const group = area(row.path);
        record(groups, group, row.status);
        record(sections, group.split("/")[0], row.status);
    }
    return {
        ...details,
        ...scope,
        skips: Object.fromEntries(skips),
        groups: sorted(groups),
        sections: sorted(sections),
    };
}

export function verifySummary(aggregate, summary) {
    for (const [key, value] of Object.entries(aggregate)) {
        // Historical full-suite summaries predate the explicit filter field.
        if (key === "filter" && !Object.hasOwn(summary, key) && value === "") {
            continue;
        }
        if (!isDeepStrictEqual(value, summary[key])) {
            throw new Error("Summary does not match report field " + key);
        }
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const [report, option, summary, ...rest] = process.argv.slice(2);
        if (
            !report ||
            rest.length ||
            (option !== undefined && (option !== "--check" || !summary))
        ) {
            throw new Error("Usage: node tools/test262/aggregate.mjs REPORT [--check SUMMARY]");
        }
        const aggregate = aggregateReport(report);
        if (option === "--check") {
            verifySummary(aggregate, JSON.parse(readFileSync(summary, "utf8")));
            console.log("Summary matches the native Test262 report.");
        } else {
            console.log(JSON.stringify(aggregate, null, 2));
        }
    } catch (error) {
        console.error(error.message);
        process.exitCode = 2;
    }
}
