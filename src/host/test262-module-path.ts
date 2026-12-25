import type { ScriptObservationRequest } from "./script-observation-types.js";

export function validateModuleInputs(request: ScriptObservationRequest, test262: boolean): void {
    const inputs = request.moduleInputs;
    if (inputs === undefined) {
        return;
    }
    if (
        !test262 ||
        typeof inputs.directory !== "string" ||
        inputs.directory.length === 0 ||
        (inputs.goal !== "script" && inputs.goal !== "module")
    ) {
        throw new Error("invalid module inputs");
    }
    for (const unit of request.units) {
        if (
            typeof unit.path !== "string" ||
            !test262SourcePath(unit.path) ||
            !unit.path.startsWith(unit.role + "/")
        ) {
            throw new Error("invalid module input path");
        }
    }
}

export function test262SourcePath(path: string): boolean {
    if (!(path.startsWith("test/") || path.startsWith("harness/"))) {
        return false;
    }
    if (path.includes("\\") || path.includes(":") || path.includes("\0")) {
        return false;
    }
    for (const part of path.split("/")) {
        if (part.length === 0 || part === "." || part === "..") {
            return false;
        }
    }
    return true;
}

export function resolveTest262Module(referrer: string, specifier: string): string | null {
    if (
        !test262SourcePath(referrer) ||
        !(specifier.startsWith("./") || specifier.startsWith("../")) ||
        specifier.includes("\\") ||
        specifier.includes(":") ||
        specifier.includes("\0")
    ) {
        return null;
    }
    const parts = referrer.split("/");
    parts.pop();
    for (const part of specifier.split("/")) {
        if (part === "." || part.length === 0) {
            continue;
        }
        if (part === "..") {
            if (parts.length <= 1) {
                return null;
            }
            parts.pop();
        } else {
            parts.push(part);
        }
    }
    const path = parts.join("/");
    return test262SourcePath(path) ? path : null;
}
