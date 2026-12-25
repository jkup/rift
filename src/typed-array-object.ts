import { GuestBufferView } from "./binary-buffer.js";
import {
    convertElement,
    elementSize,
    readElement,
    writeElement,
    type ElementKind,
} from "./binary-elements.js";
import { canonicalNumericIndex } from "./property-keys.js";
import {
    UNDEFINED,
    normal,
    validatePropertyDescriptor,
    validatePropertyDescriptorUpdate,
    type BooleanCompletion,
    type InternalBooleanCompletion,
    type OperationContext,
    type PropertyDescriptor,
    type PropertyDescriptorUpdate,
    type PropertyKey,
    type PropertyKeysCompletion,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import type { GuestArrayBuffer } from "./binary-buffer.js";
import type { GuestObject } from "./runtime.js";
import type { Location } from "./syntax.js";

// ECMA-262 10.4.5: integer-indexed properties are virtual byte-store entries.
// https://tc39.es/ecma262/#sec-typedarray-exotic-objects
export class GuestTypedArray extends GuestBufferView {
    constructor(
        proto: GuestObject,
        buffer: GuestArrayBuffer,
        byteOffset: number,
        fixedByteLength: number | null,
        readonly elementKind: ElementKind,
    ) {
        super(proto, buffer, byteOffset, fixedByteLength);
    }

    get elementLength(): number {
        const bytes = this.viewByteLength();
        return bytes < 0 ? 0 : Math.floor(bytes / elementSize(this.elementKind));
    }

    validIndex(index: number): boolean {
        return (
            Number.isInteger(index) &&
            !Object.is(index, -0) &&
            index >= 0 &&
            index < this.elementLength
        );
    }

    readIndex(index: number): Value {
        if (!this.validIndex(index)) {
            return UNDEFINED;
        }
        return readElement(
            this.buffer.data,
            this.byteOffset + index * elementSize(this.elementKind),
            this.elementKind,
            true,
        );
    }

    writeIndex(
        index: number,
        value: Value,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        // Conversion is required even for invalid indices, and can invalidate a
        // previously valid index by detaching or resizing the backing buffer.
        const converted = convertElement(this.elementKind, value, context, loc);
        if (converted.type === "throw") {
            return converted;
        }
        if (this.validIndex(index)) {
            writeElement(
                this.buffer.data,
                this.byteOffset + index * elementSize(this.elementKind),
                this.elementKind,
                converted.value,
                true,
            );
        }
        return normal();
    }

    protected stopsPrototypeLookup(key: PropertyKey): boolean {
        return canonicalNumericIndex(key) !== undefined;
    }

    getOwnProperty(key: PropertyKey): PropertyDescriptor | undefined {
        const index = canonicalNumericIndex(key);
        if (index === undefined) {
            return super.getOwnProperty(key);
        }
        const value = this.readIndex(index);
        if (value.kind === "undefined") {
            return undefined;
        }
        const mutable = !this.buffer.immutable;
        return { kind: "data", value, writable: mutable, enumerable: true, configurable: mutable };
    }

    defineOwnProperty(
        key: PropertyKey,
        desc: PropertyDescriptorUpdate,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        validatePropertyDescriptorUpdate(desc);
        const index = canonicalNumericIndex(key);
        if (index === undefined) {
            return super.defineOwnProperty(key, desc, context, loc);
        }
        if (this.buffer.immutable) {
            // A compatible descriptor is a no-op. Compare the unconverted value
            // with SameValue, including NaN and signed zero.
            const result = validatePropertyDescriptor(this.getOwnProperty(key), false, desc);
            return { type: "normal", value: result.valid };
        }
        if (
            !this.validIndex(index) ||
            desc.configurable === false ||
            desc.enumerable === false ||
            desc.writable === false ||
            desc.get !== undefined ||
            desc.set !== undefined
        ) {
            return { type: "normal", value: false };
        }
        if (desc.value !== undefined) {
            const written = this.writeIndex(index, desc.value, context, loc);
            if (written.type === "throw") {
                return written;
            }
        }
        return { type: "normal", value: true };
    }

    internalSet(
        key: PropertyKey,
        value: Value,
        receiver: Value,
        context: OperationContext,
        loc: Location,
    ): InternalBooleanCompletion {
        const index = canonicalNumericIndex(key);
        if (index === undefined) {
            return super.internalSet(key, value, receiver, context, loc);
        }
        if (this.buffer.immutable) {
            return { type: "normal", value: false };
        }
        if (receiver.kind === "object" && receiver.object === this) {
            const written = this.writeIndex(index, value, context, loc);
            return written.type === "throw" ? written : { type: "normal", value: true };
        }
        if (!this.validIndex(index)) {
            return { type: "normal", value: true };
        }
        return super.internalSet(key, value, receiver, context, loc);
    }

    internalDelete(
        key: PropertyKey,
        context?: OperationContext,
        loc?: Location,
    ): InternalBooleanCompletion {
        const index = canonicalNumericIndex(key);
        return index === undefined
            ? super.internalDelete(key, context, loc)
            : { type: "normal", value: !this.validIndex(index) };
    }

    preventExtensions(): BooleanCompletion {
        // A fixed-length view of a growable shared buffer never loses
        // indices. Resizable ordinary buffers can shrink under any view.
        if (
            this.fixedByteLength === null ||
            (!this.buffer.shared && this.buffer.maxByteLength !== null)
        ) {
            return { type: "normal", value: false };
        }
        return super.preventExtensions();
    }

    ownPropertyKeys(): PropertyKey[] {
        const keys: PropertyKey[] = [];
        for (let index = 0; index < this.elementLength; index++) {
            keys.push(String(index));
        }
        for (const key of super.ownPropertyKeys()) {
            keys.push(key);
        }
        return keys;
    }

    internalOwnPropertyKeys(context: OperationContext, loc: Location): PropertyKeysCompletion {
        const keys: PropertyKey[] = [];
        const length = this.elementLength;
        for (let index = 0; index < length; index++) {
            const tick = context.tick(loc);
            if (tick.type === "throw") {
                return tick;
            }
            keys.push(String(index));
        }
        for (const key of super.ownPropertyKeys()) {
            keys.push(key);
        }
        return { type: "normal", value: keys };
    }

    get properties(): Map<PropertyKey, PropertyDescriptor> {
        const snapshot = new Map<PropertyKey, PropertyDescriptor>();
        for (const key of this.ownPropertyKeys()) {
            const descriptor = this.getOwnProperty(key);
            if (descriptor !== undefined) {
                snapshot.set(key, descriptor);
            }
        }
        return snapshot;
    }
}
