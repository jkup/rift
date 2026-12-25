import { normal, type OperationContext, type ValueCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

// Bootstrapping the intrinsic graph allocates hundreds of objects. Use the same
// charge for guest-created ShadowRealms and host-created Test262 Realms.
export function chargeRealmCreation(context: OperationContext, loc: Location): ValueCompletion {
    for (let step = 0; step < 1000; step++) {
        const budget = context.tick(loc);
        if (budget.type === "throw") {
            return budget;
        }
    }
    return normal();
}
