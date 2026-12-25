import { normal, resourceFailure, type OperationContext, type ValueCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

export function chargeScriptSource(
    text: string,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    return chargeSourceUnits(
        text.length,
        "script source exceeds 100000 UTF-16 units",
        context,
        loc,
    );
}

// A byte module's source unit is a byte. Charge the read separately from the
// allocation of the guest buffer, just as parsing follows a charged text read.
export function chargeByteSource(
    length: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    return chargeSourceUnits(length, "module source exceeds 100000 bytes", context, loc);
}

function chargeSourceUnits(
    length: number,
    message: string,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (length > 100000) {
        return resourceFailure("source-units", length, 100000, message, loc);
    }
    for (let index = 0; index < length; index++) {
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
    }
    return normal();
}
