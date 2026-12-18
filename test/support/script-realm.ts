import { Realm } from "../../src/realm.js";
import type { Value } from "../../src/runtime.js";

export function fresh(): Realm {
    return new Realm((_line: string) => {}, "script");
}

export function define(realm: Realm, name: string, value: Value): void {
    realm.defineScriptGlobal(name, { value, writable: true, enumerable: true, configurable: true });
}

export function own(realm: Realm, name: string): Value {
    const property = realm.globalObject.getOwnProperty(name);
    if (property === undefined || property.kind !== "data") {
        throw new Error("missing " + name);
    }
    return property.value;
}
