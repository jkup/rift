import type { MutableScope, DeclarationNodes } from "./script-declaration-types.js";
import type { Location } from "./syntax.js";

export function recordIdentifierUse(
    name: string,
    loc: Location,
    scope: number,
    scopes: MutableScope[],
    arrowScopes: Set<number>,
    nodes: DeclarationNodes | null,
    initializerArguments: Location[],
): void {
    if (name !== "arguments" && name !== "eval") {
        return;
    }
    let current: number | null = scope;
    while (current !== null) {
        const parent: MutableScope = scopes[current];
        if (parent.kind === "function" && !arrowScopes.has(current)) {
            nodes?.argumentsScopes?.add(current);
            return;
        }
        if (parent.kind === "field-initializer" || parent.kind === "static-block") {
            if (name === "arguments") {
                initializerArguments.push(loc);
            }
            return;
        }
        current = parent.parent;
    }
    if (name === "arguments") {
        nodes?.freeArguments?.push(loc);
    }
}
