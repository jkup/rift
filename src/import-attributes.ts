import type { ImportAttribute } from "./module-syntax.js";
import { stringCompare } from "./strings.js";
import {
    languageFailure,
    type OperationContext,
    type ThrowCompletion,
    type Value,
} from "./runtime.js";
import type { Location } from "./syntax.js";

type AttributesCompletion = { type: "normal"; attributes: ImportAttribute[] } | ThrowCompletion;

function enumerableEntries(
    input: Value,
    context: OperationContext,
    loc: Location,
): { type: "normal"; entries: { key: string; value: Value }[] } | ThrowCompletion {
    if (input.kind !== "object") {
        return languageFailure(
            context.realm,
            "TypeError",
            "import attributes must be an object",
            loc,
        );
    }
    const keys = input.object.internalOwnPropertyKeys(context, loc);
    if (keys.type === "throw") {
        return keys;
    }
    const entries: { key: string; value: Value }[] = [];
    for (const key of keys.value) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        if (typeof key !== "string") {
            continue;
        }
        const descriptor = input.object.internalGetOwnProperty(key, context, loc);
        if (descriptor.type === "throw") {
            return descriptor;
        }
        if (descriptor.value === undefined || !descriptor.value.enumerable) {
            continue;
        }
        const value = input.object.internalGet(key, input, context, loc);
        if (value.type === "throw") {
            return value;
        }
        entries.push({ key, value: value.value });
    }
    return { type: "normal", entries };
}

// EvaluateImportCall collects every enumerable value before validating any
// attribute. In particular a later getter still runs after a non-string value.
export function importAttributes(
    options: Value,
    context: OperationContext,
    loc: Location,
): AttributesCompletion {
    if (options.kind === "undefined") {
        return { type: "normal", attributes: [] };
    }
    if (options.kind !== "object") {
        return languageFailure(context.realm, "TypeError", "import options must be an object", loc);
    }
    const input = options.object.internalGet("with", options, context, loc);
    if (input.type === "throw") {
        return input;
    }
    if (input.value.kind === "undefined") {
        return { type: "normal", attributes: [] };
    }
    const entries = enumerableEntries(input.value, context, loc);
    if (entries.type === "throw") {
        return entries;
    }
    const attributes: ImportAttribute[] = [];
    for (const entry of entries.entries) {
        if (entry.value.kind !== "string") {
            return languageFailure(
                context.realm,
                "TypeError",
                "import attribute values must be strings",
                loc,
            );
        }
        attributes.push({ key: entry.key, value: entry.value.value });
    }
    for (const attribute of attributes) {
        if (!context.realm.modules.supportedAttributes.has(attribute.key)) {
            return languageFailure(
                context.realm,
                "TypeError",
                "unsupported import attribute: " + attribute.key,
                loc,
            );
        }
    }
    attributes.sort((left: ImportAttribute, right: ImportAttribute): number =>
        stringCompare(left.key, right.key),
    );
    return { type: "normal", attributes };
}
