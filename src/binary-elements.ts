import { toNumber } from "./conversion.js";
import { toBigInt, type NumericCompletion, type NumericValue } from "./numeric.js";
import { toPrimitive } from "./primitive-conversion.js";
import { roundToFloat16 } from "./builtins/math-f16.js";
import type { OperationContext, Value } from "./runtime.js";
import type { Location } from "./syntax.js";

export type ElementKind =
    | "Int8"
    | "Uint8"
    | "Uint8Clamped"
    | "Int16"
    | "Uint16"
    | "Int32"
    | "Uint32"
    | "Float16"
    | "Float32"
    | "Float64"
    | "BigInt64"
    | "BigUint64";

export const elementKinds: ElementKind[] = [
    "Int8",
    "Uint8",
    "Uint8Clamped",
    "Int16",
    "Uint16",
    "Int32",
    "Uint32",
    "Float16",
    "Float32",
    "Float64",
    "BigInt64",
    "BigUint64",
];

export function elementSize(kind: ElementKind): number {
    switch (kind) {
        case "Int8":
        case "Uint8":
        case "Uint8Clamped":
            return 1;
        case "Int16":
        case "Uint16":
        case "Float16":
            return 2;
        case "Int32":
        case "Uint32":
        case "Float32":
            return 4;
        default:
            return 8;
    }
}

export function isBigIntElement(kind: ElementKind): boolean {
    return kind === "BigInt64" || kind === "BigUint64";
}

export function convertElement(
    kind: ElementKind,
    value: Value,
    context: OperationContext,
    loc: Location,
): NumericCompletion {
    if (isBigIntElement(kind)) {
        const converted = toBigInt(value, context, loc);
        return converted.type === "throw"
            ? converted
            : { type: "normal", value: { kind: "bigint", value: converted.value } };
    }
    const primitive = toPrimitive(value, "number", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const converted = toNumber(primitive.value, loc, context.realm);
    return converted.type === "throw"
        ? converted
        : { type: "normal", value: { kind: "number", value: converted.value } };
}

function decodeFloat16(bits: number): number {
    const negative = (bits & 32768) !== 0;
    const exponent = (bits >>> 10) & 31;
    const fraction = bits & 1023;
    let value = fraction * 0.000000059604644775390625;
    if (exponent === 31) {
        value = fraction === 0 ? Infinity : NaN;
    } else if (exponent !== 0) {
        value = (1024 + fraction) * Math.pow(2, exponent - 25);
    }
    return negative ? -value : value;
}

function encodeFloat16(value: number): number {
    const rounded = roundToFloat16(value);
    if (rounded !== rounded) {
        return 32256;
    }
    const sign = rounded < 0 || Object.is(rounded, -0) ? 32768 : 0;
    let magnitude = Math.abs(rounded);
    if (magnitude === Infinity) {
        return sign | 31744;
    }
    if (magnitude < 0.00006103515625) {
        return sign | (magnitude * 16777216);
    }
    let exponent = 15;
    while (magnitude >= 2) {
        magnitude /= 2;
        exponent++;
    }
    while (magnitude < 1) {
        magnitude *= 2;
        exponent--;
    }
    return sign | (exponent << 10) | ((magnitude - 1) * 1024);
}

function clampUint8(value: number): number {
    if (!(value > 0)) {
        return 0;
    }
    if (value >= 255) {
        return 255;
    }
    const floor = Math.floor(value);
    const fraction = value - floor;
    if (fraction > 0.5 || (fraction === 0.5 && floor % 2 !== 0)) {
        return floor + 1;
    }
    return floor;
}

// These host DataView operations only encode/decode already-validated bytes.
// All guest conversions and bounds checks happen before reaching this layer.
export function readElement(
    data: DataView,
    index: number,
    kind: ElementKind,
    littleEndian: boolean,
): NumericValue {
    if (kind === "BigInt64") {
        return { kind: "bigint", value: data.getBigInt64(index, littleEndian) };
    }
    if (kind === "BigUint64") {
        return { kind: "bigint", value: data.getBigUint64(index, littleEndian) };
    }
    let value: number;
    switch (kind) {
        case "Int8":
            value = data.getInt8(index);
            break;
        case "Uint8":
        case "Uint8Clamped":
            value = data.getUint8(index);
            break;
        case "Int16":
            value = data.getInt16(index, littleEndian);
            break;
        case "Uint16":
            value = data.getUint16(index, littleEndian);
            break;
        case "Int32":
            value = data.getInt32(index, littleEndian);
            break;
        case "Uint32":
            value = data.getUint32(index, littleEndian);
            break;
        case "Float16":
            value = decodeFloat16(data.getUint16(index, littleEndian));
            break;
        case "Float32":
            value = data.getFloat32(index, littleEndian);
            break;
        case "Float64":
            value = data.getFloat64(index, littleEndian);
            break;
    }
    return { kind: "number", value };
}

export function writeElement(
    data: DataView,
    index: number,
    kind: ElementKind,
    value: NumericValue,
    littleEndian: boolean,
): void {
    if (value.kind === "bigint") {
        if (kind === "BigInt64") {
            data.setBigInt64(index, value.value, littleEndian);
        } else if (kind === "BigUint64") {
            data.setBigUint64(index, value.value, littleEndian);
        } else {
            throw new Error("BigInt element type mismatch");
        }
        return;
    }
    switch (kind) {
        case "Int8":
            data.setInt8(index, value.value);
            break;
        case "Uint8":
            data.setUint8(index, value.value);
            break;
        case "Uint8Clamped":
            data.setUint8(index, clampUint8(value.value));
            break;
        case "Int16":
            data.setInt16(index, value.value, littleEndian);
            break;
        case "Uint16":
            data.setUint16(index, value.value, littleEndian);
            break;
        case "Int32":
            data.setInt32(index, value.value, littleEndian);
            break;
        case "Uint32":
            data.setUint32(index, value.value, littleEndian);
            break;
        case "Float16":
            data.setUint16(index, encodeFloat16(value.value), littleEndian);
            break;
        case "Float32":
            data.setFloat32(index, value.value, littleEndian);
            break;
        case "Float64":
            data.setFloat64(index, value.value, littleEndian);
            break;
        default:
            throw new Error("Number element type mismatch");
    }
}
