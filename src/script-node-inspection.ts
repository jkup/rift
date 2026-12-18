import type { ScriptDeclarationPlan, DeclarationNodes } from "./script-declaration-types.js";
import type { Location } from "./syntax.js";

export type ScriptNodeInspection = {
    scopes: {
        id: number;
        kind: string;
        loc: Location | null;
        bodyLength: number;
        parameters: string[];
        start: number | null;
        end: number | null;
        text: string | null;
    }[];
    declarations: { id: number; kind: string; loc: Location; initializerKind: string | null }[];
};
export function inspectNamingSites(
    nodes: DeclarationNodes,
): { loc: Location; eligible: boolean }[] {
    const result: { loc: Location; eligible: boolean }[] = [];
    for (const [expr, eligible] of nodes.assignmentNameEligible) {
        result.push({ loc: { line: expr.loc.line, column: expr.loc.column }, eligible });
    }
    result.sort((a, b) => a.loc.line - b.loc.line || a.loc.column - b.loc.column);
    return result;
}
export function inspectScriptNodes(
    plan: ScriptDeclarationPlan,
    nodes: DeclarationNodes,
): ScriptNodeInspection {
    const result: ScriptNodeInspection = { scopes: [], declarations: [] };
    for (const scope of plan.scopes) {
        const entry = nodes.scopes.get(scope.id);
        if (entry === undefined) {
            throw new Error("missing Script scope");
        }
        const node = entry.node;
        const source = node !== null && node.kind === "function" ? node.source : null;
        result.scopes.push({
            id: scope.id,
            kind: node === null ? "script" : node.kind,
            loc: node === null ? null : { line: node.loc.line, column: node.loc.column },
            bodyLength: entry.body.length,
            parameters: node !== null && node.kind === "function" ? node.params.slice() : [],
            start: source === null ? null : source.start,
            end: source === null ? null : source.end,
            text: source === null ? null : source.source.text.slice(source.start, source.end),
        });
    }
    for (const declaration of plan.declarations) {
        const entry = nodes.declarations.get(declaration.id);
        if (entry === undefined) {
            throw new Error("missing Script declaration");
        }
        result.declarations.push({
            id: declaration.id,
            kind: entry.node.kind,
            loc: { line: entry.node.loc.line, column: entry.node.loc.column },
            initializerKind: entry.initializer === null ? null : entry.initializer.kind,
        });
    }
    return result;
}
