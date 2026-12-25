import type { AtomicWaiters } from "./atomic-waiters.js";
import {
    GuestObject,
    languageFailure,
    normal,
    type OperationContext,
    type ValueCompletion,
    type ThrowCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

export type BufferStorageKind = "ordinary" | "shared" | "immutable";

// Storage primitives only. Guest coercion, bounds, detachment and resizing are
// checked by Rift before any host byte access. All views retain this guest buffer,
// so replacing its storage never leaves a view pointing to stale host memory.
// The shared brand models a single guest agent. No host thread can observe a
// grow in progress, so shared and ordinary buffers can use the same storage.
export class GuestArrayBuffer extends GuestObject {
    bytes: Uint8Array;
    data: DataView;
    detached = false;
    waiters: AtomicWaiters | null = null;

    constructor(
        proto: GuestObject,
        byteLength: number,
        readonly maxByteLength: number | null,
        readonly storageKind: BufferStorageKind = "ordinary",
    ) {
        super(proto);
        const storage = new ArrayBuffer(byteLength);
        this.bytes = new Uint8Array(storage);
        this.data = new DataView(storage);
    }

    get shared(): boolean {
        return this.storageKind === "shared";
    }

    get immutable(): boolean {
        return this.storageKind === "immutable";
    }

    get byteLength(): number {
        return this.bytes.length;
    }

    resizeStorage(byteLength: number): void {
        const storage = new ArrayBuffer(byteLength);
        const bytes = new Uint8Array(storage);
        const count = Math.min(byteLength, this.byteLength);
        for (let index = 0; index < count; index++) {
            bytes[index] = this.bytes[index];
        }
        this.bytes = bytes;
        this.data = new DataView(storage);
    }

    detach(): void {
        this.detached = true;
        const empty = new ArrayBuffer(0);
        this.bytes = new Uint8Array(empty);
        this.data = new DataView(empty);
    }
}

export class GuestBufferView extends GuestObject {
    constructor(
        proto: GuestObject,
        readonly buffer: GuestArrayBuffer,
        readonly byteOffset: number,
        readonly fixedByteLength: number | null,
    ) {
        super(proto);
    }

    // -1 denotes an out-of-bounds or detached view; zero is a valid empty view.
    viewByteLength(): number {
        if (this.buffer.detached || this.byteOffset > this.buffer.byteLength) {
            return -1;
        }
        const available = this.buffer.byteLength - this.byteOffset;
        if (this.fixedByteLength === null) {
            return available;
        }
        return this.fixedByteLength > available ? -1 : this.fixedByteLength;
    }
}

// Charge allocation/copy work before mutating storage. One step per 64 bytes
// bounds total allocation by the session budget without a per-byte guest loop.
export function chargeBufferBytes(
    length: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    for (let index = 0; index < length; index += 64) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
    }
    return normal();
}

export type BufferCompletion = { type: "normal"; value: GuestArrayBuffer } | ThrowCompletion;

export function allocateBuffer(
    proto: GuestObject,
    length: number,
    maxByteLength: number | null,
    context: OperationContext,
    loc: Location,
    storageKind: BufferStorageKind = "ordinary",
): BufferCompletion {
    // A portable allocation ceiling, independent of host address space. The
    // execution budget normally stops large requests well before this ceiling.
    if (length > 2147483647 || (maxByteLength !== null && maxByteLength > 2147483647)) {
        return languageFailure(
            context.realm,
            "RangeError",
            "ArrayBuffer allocation too large",
            loc,
        );
    }
    if (maxByteLength !== null && length > maxByteLength) {
        return languageFailure(context.realm, "RangeError", "byte length exceeds maximum", loc);
    }
    const charged = chargeBufferBytes(length, context, loc);
    if (charged.type === "throw") {
        return charged;
    }
    return {
        type: "normal",
        value: new GuestArrayBuffer(proto, length, maxByteLength, storageKind),
    };
}

export function copyBufferBytes(
    target: GuestArrayBuffer,
    targetOffset: number,
    source: GuestArrayBuffer,
    sourceOffset: number,
    count: number,
): void {
    // Callers already checked bounds and charged the operation. Forward order
    // is explicit: species-created views can require sequential overlapping
    // reads/writes. Use moveBufferBytes when the operation requires a snapshot.
    for (let index = 0; index < count; index++) {
        target.bytes[targetOffset + index] = source.bytes[sourceOffset + index];
    }
}

export function moveBufferBytes(
    target: GuestArrayBuffer,
    targetOffset: number,
    source: GuestArrayBuffer,
    sourceOffset: number,
    count: number,
): void {
    if (target === source && targetOffset > sourceOffset && targetOffset < sourceOffset + count) {
        for (let index = count - 1; index >= 0; index--) {
            target.bytes[targetOffset + index] = source.bytes[sourceOffset + index];
        }
    } else {
        copyBufferBytes(target, targetOffset, source, sourceOffset, count);
    }
}
