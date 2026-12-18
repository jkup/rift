import type { DestructuringPattern, Expr } from "./syntax.js";

// The parser also uses these predicates. Keep runtime frame operations separate
// so ScriptC can check parser-only entries without lowering guest object types.
export function isSuspendingGeneratorExpression(expression: Expr | null): boolean {
    return (
        expression !== null &&
        (expression.kind === "yield" ||
            expression.kind === "await" ||
            ((expression.kind === "import-call" ||
                expression.kind === "private-in" ||
                expression.kind === "class" ||
                expression.kind === "chain" ||
                expression.kind === "destructure" ||
                expression.kind === "super-call" ||
                expression.kind === "array" ||
                expression.kind === "super-member" ||
                expression.kind === "update" ||
                expression.kind === "compound" ||
                expression.kind === "assign" ||
                expression.kind === "object" ||
                expression.kind === "template" ||
                expression.kind === "new" ||
                expression.kind === "call" ||
                expression.kind === "member" ||
                expression.kind === "binary" ||
                expression.kind === "conditional" ||
                expression.kind === "unary") &&
                expression.suspends === true))
    );
}

export function isSuspendingPattern(pattern: DestructuringPattern): boolean {
    const pending = [pattern];
    while (pending.length !== 0) {
        const current = pending.pop()!;
        if (current.kind === "target" && isSuspendingGeneratorExpression(current.target)) {
            return true;
        }
        if (current.kind === "array-pattern") {
            for (const element of current.elements) {
                if (element === null) {
                    continue;
                }
                if (isSuspendingGeneratorExpression(element.initializer)) {
                    return true;
                }
                pending.push(element.pattern);
            }
            if (current.rest !== null) {
                pending.push(current.rest);
            }
        } else if (current.kind === "object-pattern") {
            for (const property of current.properties) {
                if (
                    isSuspendingGeneratorExpression(property.key) ||
                    isSuspendingGeneratorExpression(property.element.initializer)
                ) {
                    return true;
                }
                pending.push(property.element.pattern);
            }
            if (current.rest !== null) {
                pending.push(current.rest);
            }
        }
    }
    return false;
}
