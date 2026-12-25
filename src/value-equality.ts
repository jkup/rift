import type { Value } from "./runtime.js";

// Strict equality, SameValueZero and SameValue always compare object identity,
// including host objects carrying [[IsHTMLDDA]].
export function equal(left: Value, right: Value): boolean {
    switch (left.kind) {
        case "undefined":
            return right.kind === "undefined";
        case "null":
            return right.kind === "null";
        case "boolean":
            return right.kind === "boolean" && left.value === right.value;
        case "number":
            return right.kind === "number" && left.value === right.value;
        case "string":
            return right.kind === "string" && left.value === right.value;
        case "bigint":
            return right.kind === "bigint" && left.value === right.value;
        case "symbol":
            return right.kind === "symbol" && left.value === right.value;
        case "object":
            return right.kind === "object" && left.object === right.object;
    }
}
export function sameValueZero(left: Value, right: Value): boolean {
    if (left.kind === "number" && right.kind === "number" && Number.isNaN(left.value)) {
        return Number.isNaN(right.value);
    }
    return equal(left, right);
}

// SameValue differs from strict equality only for NaN and signed zero.
export function sameValue(left: Value, right: Value): boolean {
    if (left.kind === "number" && right.kind === "number") {
        if (Number.isNaN(left.value)) {
            return Number.isNaN(right.value);
        }
        if (left.value === 0 && right.value === 0) {
            return 1 / left.value === 1 / right.value;
        }
    }
    return equal(left, right);
}
