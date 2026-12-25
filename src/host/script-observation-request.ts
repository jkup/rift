import { test262SourcePath, validateModuleInputs } from "./test262-module-path.js";
import type { ScriptObservationRequest, ObservationUnit } from "./script-observation-types.js";

export function validateObservationRequest(
    request: ScriptObservationRequest,
    test262: boolean,
): void {
    validateModuleInputs(request, test262);
    if (
        !Number.isSafeInteger(request.steps) ||
        request.steps < 0 ||
        !Number.isSafeInteger(request.calls) ||
        request.calls < 0 ||
        request.units.length === 0
    ) {
        throw new Error("invalid Script request");
    }
    for (let n = 0; n < request.units.length; n++) {
        const unit = request.units[n];
        if (
            unit.id !== "u" + n ||
            unit.role !== (n === request.units.length - 1 ? "test" : "harness")
        ) {
            throw new Error("invalid Script occurrence order");
        }
    }
}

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

export function readObservationInput(
    args: string[],
    read: (path: string) => string,
): {
    request: ScriptObservationRequest;
    resultPath: string;
    test262: boolean;
} {
    const parsed = parseObservationArguments(args);
    for (let n = 0; n < parsed.files.length; n++) {
        parsed.request.units[n].text = read(parsed.files[n]);
    }
    return { request: parsed.request, resultPath: parsed.resultPath, test262: parsed.test262 };
}
