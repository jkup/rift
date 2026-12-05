import type { DestructuringPattern, ForEachStmt, VarStmt } from "./syntax.js";

export function patternInferredName(pattern: DestructuringPattern): string | null {
    if (pattern.kind === "target") {
        return pattern.inferredName;
    }
    return pattern.kind === "binding" ? pattern.site.name : null;
}

export function forInInitializer(statement: ForEachStmt): VarStmt | null {
    const head = statement.head;
    return statement.kind === "for-in" && head.kind === "var" && head.declarations[0].init !== null
        ? head
        : null;
}
