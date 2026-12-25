import { intervalFor, RadixResources } from "./number-radix-internal.js";

// Guest receiver, argument conversion and range checks precede this boundary.
export function numberToFixed(value: number, digits: number): string {
    return value.toFixed(digits);
}
export function numberToExponential(value: number, digits: number, shortest: boolean): string {
    return shortest ? value.toExponential() : formatSignificant(value, digits + 1, true);
}
export function numberToPrecision(value: number, digits: number): string {
    return formatSignificant(value, digits, false);
}

// ScriptC uses the shortest decimal's exponent to round explicit significant
// digits. That can use a grid ten times too coarse just below a power of ten,
// e.g. the binary64 value spelled 1e-21. Normalize the exact ratio first.
function formatSignificant(value: number, precision: number, exponential: boolean): string {
    if (value === 0) {
        const zero = precision === 1 ? "0" : "0." + "0".repeat(precision - 1);
        return exponential ? zero + "e+0" : zero;
    }
    const magnitude = Math.abs(value);
    const interval = intervalFor(magnitude, new RadixResources());
    let numerator = interval.r;
    let denominator = interval.d;

    // Binary64 exponents range from -324 to 308 in decimal. Correct the
    // logarithm estimate by exact comparison to keep the ratio in [1, 10).
    let exponent = Math.floor(Math.log10(magnitude));
    if (exponent < 0) {
        numerator *= 10n ** BigInt(-exponent);
    } else {
        denominator *= 10n ** BigInt(exponent);
    }
    if (numerator < denominator) {
        numerator *= 10n;
        exponent--;
    } else if (numerator >= 10n * denominator) {
        denominator *= 10n;
        exponent++;
    }

    // Round once, choosing the larger significand on a tie. A carry can
    // change both the exponent and toPrecision's choice of notation.
    const scaled = numerator * 10n ** BigInt(precision - 1);
    const rounded = (2n * scaled + denominator) / (2n * denominator);
    let digits = rounded.toString(10);
    if (digits.length > precision) {
        digits = digits.slice(0, precision);
        exponent++;
    }
    const sign = value < 0 ? "-" : "";
    if (exponential || exponent < -6 || exponent >= precision) {
        const mantissa = precision === 1 ? digits : digits[0] + "." + digits.slice(1);
        return sign + mantissa + (exponent < 0 ? "e" : "e+") + String(exponent);
    }
    if (exponent < 0) {
        return sign + "0." + "0".repeat(-exponent - 1) + digits;
    }
    const point = exponent + 1;
    if (point === precision) {
        return sign + digits;
    }
    return sign + digits.slice(0, point) + "." + digits.slice(point);
}
