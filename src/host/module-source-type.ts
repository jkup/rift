import type { ModuleRequest } from "../module-syntax.js";
import { languageFailure, type OperationContext, type ThrowCompletion } from "../runtime.js";
import type { Location } from "../syntax.js";

// This file host recognizes JSON by its extension. Attribute validation happens
// on every request, including cache hits, so a prior valid import cannot bypass
// the type requirement of a later request.
export function moduleSourceType(
    id: string,
    request: ModuleRequest,
    context: OperationContext,
    loc: Location,
): { type: "normal"; format: "json" | "javascript" | "text" | "bytes" } | ThrowCompletion {
    const format = id.endsWith(".json") ? "json" : "javascript";
    let requested: string | null = null;
    for (const attribute of request.attributes) {
        if (attribute.key === "type") {
            requested = attribute.value;
        }
    }
    if (requested === "text" || requested === "bytes") {
        return { type: "normal", format: requested };
    }
    if ((format === "json" && requested !== "json") || (format !== "json" && requested !== null)) {
        return languageFailure(
            context.realm,
            "TypeError",
            "import type does not match module source",
            loc,
        );
    }
    return { type: "normal", format };
}
