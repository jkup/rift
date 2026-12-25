import { readFileSync, writeFileSync } from "node:fs";
import { readObservationInput } from "./script-observation-request.js";
import {
    observeScripts,
    validateConformanceScriptArguments,
    produceConformanceScripts,
} from "./script-observation.js";
import { scriptObservationJSONRecord } from "./script-observation-json.js";

function main(args: string[]): void {
    if (args[0] === "conformance") {
        validateConformanceScriptArguments(args);
        const sourceTexts: string[] = [];
        for (let n = 14; n < args.length; n += 3) {
            sourceTexts.push(readFileSync(args[n + 2], "utf8"));
        }
        const result = produceConformanceScripts(args, sourceTexts);
        writeFileSync(args[6], scriptObservationJSONRecord(result), {
            encoding: "utf8",
            flag: "wx",
        });
        return;
    }
    const parsed = readObservationInput(args, (path) => readFileSync(path, "utf8"));
    const result = observeScripts(parsed.request, parsed.test262);
    writeFileSync(parsed.resultPath, scriptObservationJSONRecord(result), "utf8");
}

try {
    main(process.argv.slice(2));
} catch {
    console.error("Script observation driver fault");
    process.exitCode = 70;
}
