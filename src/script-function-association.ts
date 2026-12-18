import type { ScriptDeclarationPlan, DeclarationNodes } from "./script-declaration-types.js";
import { hasParameterExpressions } from "./formal-parameters.js";
import type { Declaration } from "./script-declaration-types.js";
import type { FunctionSource } from "./syntax.js";

export function functionInstantiationName(
    source: FunctionSource,
    declaration: Declaration | null,
    inferredName: string | null,
    module: boolean,
): string {
    if (source.name !== undefined) {
        return source.name.name;
    }
    if (declaration === null) {
        return inferredName ?? "";
    }
    const name = declaration.site.name;
    return module && name === "*default*" ? "default" : name;
}

export function validateScriptFunction(
    plan: ScriptDeclarationPlan,
    nodes: DeclarationNodes,
    scopeId: number,
) {
    if (!Number.isInteger(scopeId) || scopeId < 0 || scopeId >= plan.scopes.length) {
        throw new Error("invalid Script function scope");
    }
    const scope = plan.scopes[scopeId];
    const entry = nodes.scopes.get(scopeId);
    const fn = plan.functions.find((candidate) => candidate.scope === scopeId);
    if (
        scope.kind !== "function" ||
        fn === undefined ||
        scope.strict !== fn.strictness.strict ||
        entry === undefined ||
        entry.node === null ||
        entry.node.kind !== "function"
    ) {
        throw new Error("invalid Script function association");
    }
    if (
        scope.parent === null ||
        fn.strictness.inheritedStrict !== plan.scopes[scope.parent].strict ||
        scope.strict !== (fn.strictness.ownStrict || fn.strictness.inheritedStrict)
    ) {
        throw new Error("invalid Script function strictness");
    }
    const node = entry.node;
    const source = node.source;
    if (
        source === null ||
        source.source !== nodes.source ||
        source.source.text !== plan.unit.text ||
        source.start !== fn.start ||
        source.end !== fn.end ||
        entry.body !== node.body
    ) {
        throw new Error("invalid Script function provenance");
    }
    return { scope, fn, node, source };
}

export function functionNeedsArguments(
    plan: ScriptDeclarationPlan,
    nodes: DeclarationNodes,
    scopeId: number,
): boolean {
    let used = nodes.argumentsScopes !== undefined && nodes.argumentsScopes.has(scopeId);
    if (!used && plan.legacyBlockFunctions !== undefined) {
        for (const id of plan.legacyBlockFunctions) {
            const declaration = plan.declarations[id];
            if (declaration.variableScope === scopeId && declaration.site.name === "arguments") {
                used = true;
            }
        }
    }
    if (!used) {
        return false;
    }
    const entry = validateScriptFunction(plan, nodes, scopeId);
    if (entry.source.arrow === true) {
        return false;
    }
    for (const formal of entry.scope.formals) {
        if (formal.name === "arguments") {
            return false;
        }
    }
    if (!hasParameterExpressions(entry.node.parameters)) {
        if (entry.scope.lexicalNames.includes("arguments")) {
            return false;
        }
        for (const id of entry.scope.varDeclarations) {
            const declaration = plan.declarations[id];
            if (declaration.kind === "function" && declaration.site.name === "arguments") {
                return false;
            }
        }
    }
    return true;
}
