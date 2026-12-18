import { test262SourcePath } from "./test262-module-path.js";
import type { ScriptObservationRequest } from "./script-observation-types.js";
import { readFileSync, writeFileSync } from "node:fs";
import {
    observeScripts,
    validateConformanceScriptArguments,
    produceConformanceScripts,
    type ObservationUnit,
} from "./script-observation.js";
import { scriptObservationJSONRecord } from "./script-observation-json.js";

function decimal(text: string): number {
    if (text.length === 0) {
        throw new Error("empty limit");
    }
    for (let n = 0; n < text.length; n++) {
        if (text.charCodeAt(n) < 48 || text.charCodeAt(n) > 57) {
            throw new Error("nondecimal limit");
        }
    }
    const value = Number(text);
    if (!Number.isSafeInteger(value)) {
        throw new Error("unsafe limit");
    }
    return value;
}
function identifier(text: string): void {
    if (text.length === 0) {
        throw new Error("empty identifier");
    }
    for (let n = 0; n < text.length; n++) {
        if (text.charCodeAt(n) < 33 || text.charCodeAt(n) > 126) {
            throw new Error("invalid identifier");
        }
    }
}
function parseObservationArguments(args: string[]): {
    request: ScriptObservationRequest;
    files: string[];
    resultPath: string;
    test262: boolean;
} {
    const modules = args[0] === "test262-modules";
    const start = modules ? 10 : 8;
    const width = modules ? 4 : 3;
    if (args.length < start + width || (args.length - start) % width !== 0) {
        throw new Error("invalid Script argument count");
    }
    if (args[0] !== "script-observation" && args[0] !== "test262" && !modules) {
        throw new Error("invalid Script mode");
    }
    const action = args[1];
    if (action !== "execute" && action !== "parse-only" && action !== "execute-async") {
        throw new Error("invalid Script action");
    }
    identifier(args[2]);
    identifier(args[4]);
    if (args[3].length !== 64) {
        throw new Error("invalid request hash");
    }
    for (let n = 0; n < args[3].length; n++) {
        const c = args[3].charCodeAt(n);
        if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) {
            throw new Error("invalid request hash");
        }
    }
    const steps = decimal(args[6]),
        calls = decimal(args[7]);

    const request: ScriptObservationRequest = {
        nonce: args[2],
        requestSha256: args[3],
        action,
        preflightId: args[4] === "-" ? null : args[4],
        steps,
        calls,
        units: [],
    };
    if (modules) {
        const variant = args[8];
        if (
            (variant !== "module" &&
                variant !== "raw" &&
                variant !== "strict" &&
                variant !== "non-strict") ||
            args[9].length === 0 ||
            args[4] !== "-"
        ) {
            throw new Error("invalid module arguments");
        }
        request.moduleInputs = {
            directory: args[9],
            goal: variant === "module" ? "module" : "script",
        };
    }
    const files: string[] = [];
    // Validate every occurrence before reading any source, including module paths.
    for (let n = start; n < args.length; n += width) {
        const role = n === args.length - width ? "test" : "harness";
        if (
            args[n] !== "u" + (n - start) / width ||
            args[n + 1] !== role ||
            args[n + width - 1].length === 0
        ) {
            throw new Error("invalid Script unit");
        }
        const unit: ObservationUnit = { id: args[n], role, text: "" };
        if (modules) {
            const path = args[n + 2];
            if (!test262SourcePath(path) || !path.startsWith(role + "/")) {
                throw new Error("invalid module source path");
            }
            unit.path = path;
        }
        request.units.push(unit);
        files.push(args[n + width - 1]);
    }
    return { request, files, resultPath: args[5], test262: args[0] !== "script-observation" };
}
function main(): void {
    const args = process.argv.slice(2);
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
    const parsed = parseObservationArguments(args);
    for (let n = 0; n < parsed.files.length; n++) {
        parsed.request.units[n].text = readFileSync(parsed.files[n], "utf8");
    }
    const result = observeScripts(parsed.request, parsed.test262);
    writeFileSync(parsed.resultPath, scriptObservationJSONRecord(result), "utf8");
}

try {
    main();
} catch {
    console.error("Script observation driver fault");
    process.exitCode = 70;
}
