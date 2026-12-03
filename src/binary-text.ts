import type { OperationContext, ThrowCompletion } from "./runtime.js";
import type { NumberCompletion } from "./conversion.js";
import type { Location } from "./syntax.js";

export const BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
export const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
export type ChunkHandling = "loose" | "strict" | "stop-before-partial";
export type DecodedBytes = { bytes: number[]; read: number; invalid: boolean };
type DecodeCompletion = { type: "normal"; value: DecodedBytes } | ThrowCompletion;

function skipWhitespace(
    text: string,
    start: number,
    context: OperationContext,
    loc: Location,
): NumberCompletion {
    let index = start;
    while (index < text.length) {
        const code = text.charCodeAt(index);
        if (code !== 9 && code !== 10 && code !== 12 && code !== 13 && code !== 32) {
            break;
        }
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        index++;
    }
    return { type: "normal", value: index };
}

function appendChunk(bytes: number[], chunk: number[], strict: boolean): boolean {
    const size = chunk.length;
    if (strict && ((size === 2 && chunk[1] % 16 !== 0) || (size === 3 && chunk[2] % 4 !== 0))) {
        return false;
    }
    bytes.push((chunk[0] << 2) | (chunk[1] >> 4));
    if (size > 2) {
        bytes.push(((chunk[1] & 15) << 4) | (chunk[2] >> 2));
    }
    if (size > 3) {
        bytes.push(((chunk[2] & 3) << 6) | chunk[3]);
    }
    return true;
}

function finishPadding(
    text: string,
    index: number,
    chunk: number[],
    handling: ChunkHandling,
    result: DecodedBytes,
    context: OperationContext,
    loc: Location,
): DecodeCompletion {
    if (chunk.length < 2) {
        result.invalid = true;
        return { type: "normal", value: result };
    }
    const skipped = skipWhitespace(text, index, context, loc);
    if (skipped.type === "throw") {
        return skipped;
    }
    index = skipped.value;
    if (chunk.length === 2) {
        if (index === text.length) {
            result.invalid = handling !== "stop-before-partial";
            return { type: "normal", value: result };
        }
        if (text[index] === "=") {
            const next = skipWhitespace(text, index + 1, context, loc);
            if (next.type === "throw") {
                return next;
            }
            index = next.value;
        }
    }
    if (index < text.length || !appendChunk(result.bytes, chunk, handling === "strict")) {
        result.invalid = true;
    } else {
        result.read = text.length;
    }
    return { type: "normal", value: result };
}

// Implements ECMA-262 FromBase64, retaining only complete chunks on an error.
// Setters must commit that prefix before throwing; factories discard it.
export function decodeBase64(
    text: string,
    alphabet: string,
    handling: ChunkHandling,
    capacity: number,
    context: OperationContext,
    loc: Location,
): DecodeCompletion {
    const result: DecodedBytes = { bytes: [], read: 0, invalid: false };
    if (capacity === 0) {
        return { type: "normal", value: result };
    }
    let chunk: number[] = [];
    let index = 0;
    while (true) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const skipped = skipWhitespace(text, index, context, loc);
        if (skipped.type === "throw") {
            return skipped;
        }
        index = skipped.value;
        if (index === text.length) {
            if (chunk.length > 0 && handling === "stop-before-partial") {
                return { type: "normal", value: result };
            }
            if (chunk.length > 0 && (handling === "strict" || chunk.length === 1)) {
                result.invalid = true;
            } else {
                if (chunk.length > 0) {
                    appendChunk(result.bytes, chunk, false);
                }
                result.read = text.length;
            }
            return { type: "normal", value: result };
        }
        const char = text[index++];
        if (char === "=") {
            return finishPadding(text, index, chunk, handling, result, context, loc);
        }
        const digit = alphabet.indexOf(char);
        if (digit < 0) {
            result.invalid = true;
            return { type: "normal", value: result };
        }
        const remaining = capacity - result.bytes.length;
        if ((remaining === 1 && chunk.length === 2) || (remaining === 2 && chunk.length === 3)) {
            return { type: "normal", value: result };
        }
        chunk.push(digit);
        if (chunk.length === 4) {
            appendChunk(result.bytes, chunk, false);
            chunk = [];
            result.read = index;
            if (result.bytes.length === capacity) {
                return { type: "normal", value: result };
            }
        }
    }
}

function hexDigit(code: number): number {
    if (code >= 48 && code <= 57) {
        return code - 48;
    }
    if (code >= 65 && code <= 70) {
        return code - 55;
    }
    if (code >= 97 && code <= 102) {
        return code - 87;
    }
    return -1;
}

export function decodeHex(
    text: string,
    capacity: number,
    context: OperationContext,
    loc: Location,
): DecodeCompletion {
    const result: DecodedBytes = { bytes: [], read: 0, invalid: text.length % 2 !== 0 };
    if (result.invalid) {
        return { type: "normal", value: result };
    }
    while (result.read < text.length && result.bytes.length < capacity) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const high = hexDigit(text.charCodeAt(result.read));
        const low = hexDigit(text.charCodeAt(result.read + 1));
        if (high < 0 || low < 0) {
            result.invalid = true;
            break;
        }
        result.bytes.push(high * 16 + low);
        result.read += 2;
    }
    return { type: "normal", value: result };
}
