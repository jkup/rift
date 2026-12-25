import type { GuestObject, Value } from "./runtime.js";
import { GuestSymbol, keyForSymbol } from "./symbols.js";

type WeakCollectionKey = GuestObject | GuestSymbol;

export function weakCollectionKey(value: Value): WeakCollectionKey | null {
    if (value.kind === "object") {
        return value.object;
    }
    if (value.kind === "symbol" && keyForSymbol(value.value) === undefined) {
        return value.value;
    }
    return null;
}

// ScriptC's typed weak storage requires one native key class per map.
// Keep each identity directly so neither wrappers nor descriptions are needed.
export class WeakKeyedCollection<T> {
    private readonly objects = new WeakMap<GuestObject, T>();
    private readonly symbols = new WeakMap<GuestSymbol, T>();

    get(key: WeakCollectionKey): T | undefined {
        return key instanceof GuestSymbol ? this.symbols.get(key) : this.objects.get(key);
    }

    has(key: WeakCollectionKey): boolean {
        return key instanceof GuestSymbol ? this.symbols.has(key) : this.objects.has(key);
    }

    delete(key: WeakCollectionKey): boolean {
        return key instanceof GuestSymbol ? this.symbols.delete(key) : this.objects.delete(key);
    }

    set(key: WeakCollectionKey, value: T): void {
        if (key instanceof GuestSymbol) {
            this.symbols.set(key, value);
        } else {
            this.objects.set(key, value);
        }
    }
}
