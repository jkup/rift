import type { PropertyKey, PropertyDescriptor } from "./runtime.js";
import { arrayIndex } from "./property-keys.js";

export function ordinaryPropertyKeys(
    properties: Map<PropertyKey, PropertyDescriptor>,
): PropertyKey[] {
    const indices: { key: PropertyKey; index: number }[] = [];
    const strings: PropertyKey[] = [];
    const symbols: PropertyKey[] = [];
    for (const key of properties.keys()) {
        const index = arrayIndex(key);
        if (typeof key !== "string") {
            symbols.push(key);
        } else if (index === undefined) {
            strings.push(key);
        } else {
            indices.push({ key, index });
        }
    }
    indices.sort((left, right) => left.index - right.index);
    const keys: PropertyKey[] = [];
    for (const entry of indices) {
        keys.push(entry.key);
    }
    for (const key of strings) {
        keys.push(key);
    }
    for (const key of symbols) {
        keys.push(key);
    }
    return keys;
}
