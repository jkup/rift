import type { GuestObject, Value } from "../../src/runtime.js";

export function obj(object: GuestObject): Value {
    return { kind: "object", object };
}

export function num(value: number): Value {
    return { kind: "number", value };
}

export function str(value: string): Value {
    return { kind: "string", value };
}
