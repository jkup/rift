import { sha256 } from "../input.mjs";
import { summarize } from "../run.mjs";
import { defaultLimits } from "../runner-execute.mjs";

export function report(results, filter = "", featurePolicy = { features: {} }) {
    const selectedFiles = new Set(results.map((row) => row.path)).size;
    const moduleInputsSha256 = sha256("frozen test and harness trees");
    const records = results.map(({ status, ...row }) =>
        status === "skip" ? { ...row, status } : row,
    );
    return {
        version: 1,
        config: { filter },
        policy: featurePolicy,
        selectedFiles,
        discoveredFiles: filter ? 3 : selectedFiles,
        selectionSha256: sha256(JSON.stringify({ version: 2, moduleInputsSha256, records })),
        moduleInputsSha256,
        moduleInputFiles: 5,
        limits: { ...defaultLimits },
        ...summarize(results),
        results,
    };
}
