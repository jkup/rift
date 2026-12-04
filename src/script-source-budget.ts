import { normal, resourceFailure, type OperationContext, type ValueCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

export function chargeScriptSource(
    text: string,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (text.length > 100000) {
        return resourceFailure(
            "source-units",
            text.length,
            100000,
            "script source exceeds 100000 UTF-16 units",
            loc,
        );
    }
    for (let index = 0; index < text.length; index++) {
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
    }
    return normal();
}
