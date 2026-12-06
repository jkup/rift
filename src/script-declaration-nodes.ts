import type { DeclarationNodes } from "./script-declaration-types.js";

// Each preparation owns fresh retention tables. They are populated only by its
// parser/collector pass and never accepted from an embedding host for execution.
export function freshDeclarationNodes(): DeclarationNodes {
    return {
        source: { text: "" },
        body: [],
        scopes: new Map(),
        declarations: new Map(),
        assignmentNameEligible: new Map(),
        argumentsScopes: new Set(),
        freeArguments: [],
    };
}
