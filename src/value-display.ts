import type { Value } from "./runtime.js";
import { symbolDescriptiveString } from "./symbols.js";

// Diagnostic/console rendering, not the guest ToString abstract operation.
export function display(value: Value): string {
    switch (value.kind) {
        case "undefined":
            return "undefined";
        case "null":
            return "null";
        case "boolean":
        case "number":
            return String(value.value);
        case "bigint":
            return value.value.toString() + "n";
        case "string":
            return value.value;
        case "symbol":
            return symbolDescriptiveString(value.value);
        case "object":
            return value.object.callable === null ? "[object Object]" : "[function]";
    }
}
