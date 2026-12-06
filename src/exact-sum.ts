// Exact finite binary64 accumulation in units of 2^-1074. At most 2^53-1
// inputs bounds the accumulator below 2^2151, independent of input order.
// Round once, ties to even, by constructing the final IEEE-754 bits.
export class ExactSum {
    private total = 0n;
    private readonly view = new DataView(new ArrayBuffer(8));
    private minusZero = true;
    private positiveInfinity = false;
    private negativeInfinity = false;
    private nan = false;

    add(value: number): void {
        if (Number.isNaN(value)) {
            this.nan = true;
            return;
        }
        if (value === Infinity) {
            this.positiveInfinity = true;
            return;
        }
        if (value === -Infinity) {
            this.negativeInfinity = true;
            return;
        }
        if (Object.is(value, -0)) {
            return;
        }
        this.minusZero = false;
        this.view.setFloat64(0, value, false);
        const bits = this.view.getBigUint64(0, false);
        const exponent = Number((bits >> 52n) & 2047n);
        const fraction = bits & 0xfffffffffffffn;
        const magnitude =
            exponent === 0 ? fraction : (fraction + 0x10000000000000n) << BigInt(exponent - 1);
        this.total += bits >> 63n === 0n ? magnitude : -magnitude;
    }

    result(): number {
        if (this.nan || (this.positiveInfinity && this.negativeInfinity)) {
            return NaN;
        }
        if (this.positiveInfinity) {
            return Infinity;
        }
        if (this.negativeInfinity) {
            return -Infinity;
        }
        if (this.minusZero) {
            return -0;
        }
        const negative = this.total < 0n;
        const magnitude = negative ? -this.total : this.total;
        let bits = magnitude;
        if (magnitude >= 0x10000000000000n) {
            let shift = Math.max(0, magnitude.toString(2).length - 53);
            let significand = magnitude >> BigInt(shift);
            if (shift > 0) {
                const remainder = magnitude - (significand << BigInt(shift));
                const half = 1n << BigInt(shift - 1);
                if (remainder > half || (remainder === half && (significand & 1n) !== 0n)) {
                    significand++;
                }
            }
            if (significand === 0x20000000000000n) {
                significand >>= 1n;
                shift++;
            }
            if (shift >= 2046) {
                return negative ? -Infinity : Infinity;
            }
            bits = (BigInt(shift + 1) << 52n) | (significand - 0x10000000000000n);
        }
        if (negative) {
            bits |= 1n << 63n;
        }
        this.view.setBigUint64(0, bits, false);
        return this.view.getFloat64(0, false);
    }
}
