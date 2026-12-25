import { readFileSync, writeFileSync } from "node:fs";
import { registerIntl } from "../src/builtins/intl/intl.js";
import { readObservationInput } from "../src/host/script-observation-request.js";
import { observeScripts } from "../src/host/script-observation.js";
import { scriptObservationJSONRecord } from "../src/host/script-observation-json.js";

// Only the optional Test262 executable links the ICU4X locale binding.
try {
    const args = process.argv.slice(2);
    if (args[0] !== "test262" && args[0] !== "test262-modules") {
        throw new Error("invalid Test262 mode");
    }
    const input = readObservationInput(args, (path) => readFileSync(path, "utf8"));
    const result = observeScripts(input.request, true, (realm) => registerIntl(realm));
    writeFileSync(input.resultPath, scriptObservationJSONRecord(result), "utf8");
} catch {
    console.error("Test262 locale driver fault");
    process.exitCode = 70;
}
