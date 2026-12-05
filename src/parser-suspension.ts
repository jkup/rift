import { isSuspendingGeneratorExpression } from "./generator-expression.js";
import type { Argument, DestructuringPattern, Expr, ForEachStmt, Stmt } from "./syntax.js";

function argumentExpressions(args: Argument[]): Expr[] {
    return args.map((arg) => (arg.kind === "spread" ? arg.expression : arg));
}

function patternExpressions(pattern: DestructuringPattern): Expr[] {
    const pending = [pattern],
        expressions: Expr[] = [];
    while (pending.length !== 0) {
        const current = pending.pop()!;
        if (current.kind === "target") {
            expressions.push(current.target);
        } else if (current.kind === "array-pattern") {
            for (const element of current.elements) {
                if (element === null) {
                    continue;
                }
                pending.push(element.pattern);
                if (element.initializer !== null) {
                    expressions.push(element.initializer);
                }
            }
            if (current.rest !== null) {
                pending.push(current.rest);
            }
        } else if (current.kind === "object-pattern") {
            for (const property of current.properties) {
                expressions.push(property.key);
                pending.push(property.element.pattern);
                if (property.element.initializer !== null) {
                    expressions.push(property.element.initializer);
                }
            }
            if (current.rest !== null) {
                pending.push(current.rest);
            }
        }
    }
    return expressions;
}

// Function bodies and class initializers have their own execution contexts.
// Only class heritage and computed keys belong to the enclosing expression.
function expressionChildren(node: Expr): Expr[] {
    switch (node.kind) {
        case "yield":
        case "await":
            return node.value === null ? [] : [node.value];
        case "private-in":
            return [node.right];
        case "class": {
            const children: Expr[] = node.heritage === null ? [] : [node.heritage];
            for (const element of node.elements) {
                if (element.kind !== "static-block") {
                    children.push(element.key);
                }
            }
            return children;
        }
        case "chain": {
            const children = [node.base];
            for (const link of node.links) {
                if (link.kind === "member") {
                    children.push(link.key);
                } else {
                    children.push(...argumentExpressions(link.args));
                }
            }
            return children;
        }
        case "destructure":
            return [node.value, ...patternExpressions(node.pattern)];
        case "super-call":
            return argumentExpressions(node.args);
        case "super-member":
            return [node.key];
        case "update":
            return [node.target];
        case "assign":
        case "compound":
            return [node.target, node.value];
        case "object": {
            const children: Expr[] = [];
            for (const property of node.properties) {
                if (property.kind !== "spread" && typeof property.key !== "string") {
                    children.push(property.key);
                }
                children.push(property.value);
            }
            return children;
        }
        case "template":
            return node.expressions;
        case "array": {
            const children: Expr[] = [];
            for (const element of node.elements) {
                if (element !== null) {
                    children.push(element.kind === "spread" ? element.expression : element);
                }
            }
            return children;
        }
        case "call":
        case "new":
            return [node.callee, ...argumentExpressions(node.args)];
        case "member":
            return [node.base, node.key];
        case "unary":
            return [node.operand];
        case "binary":
            return [node.left, node.right];
        case "conditional":
            return [node.test, node.consequent, node.alternate];
        default:
            return [];
    }
}

function markSuspending(node: Expr): void {
    // ScriptC requires a single union variant for each property write.
    switch (node.kind) {
        case "private-in":
            node.suspends = true;
            break;
        case "class":
            node.suspends = true;
            break;
        case "chain":
            node.suspends = true;
            break;
        case "destructure":
            node.suspends = true;
            break;
        case "super-call":
            node.suspends = true;
            break;
        case "super-member":
            node.suspends = true;
            break;
        case "update":
            node.suspends = true;
            break;
        case "assign":
            node.suspends = true;
            break;
        case "compound":
            node.suspends = true;
            break;
        case "object":
            node.suspends = true;
            break;
        case "template":
            node.suspends = true;
            break;
        case "array":
            node.suspends = true;
            break;
        case "call":
            node.suspends = true;
            break;
        case "new":
            node.suspends = true;
            break;
        case "member":
            node.suspends = true;
            break;
        case "unary":
            node.suspends = true;
            break;
        case "binary":
            node.suspends = true;
            break;
        case "conditional":
            node.suspends = true;
            break;
        default:
            break;
    }
}

export function admitGeneratorExpression(expression: Expr, supported: Set<Stmt | Expr>): void {
    const pending: { expression: Expr; children: Expr[] | null }[] = [
        { expression, children: null },
    ];
    while (pending.length !== 0) {
        const entry = pending.pop()!,
            node = entry.expression;
        if (entry.children !== null) {
            if (entry.children.some((child) => isSuspendingGeneratorExpression(child))) {
                markSuspending(node);
            }
            continue;
        }
        if (node.kind === "yield" || node.kind === "await") {
            supported.add(node);
        }
        const children = expressionChildren(node);
        pending.push({ expression: node, children });
        for (const child of children) {
            pending.push({ expression: child, children: null });
        }
    }
}

export function admitPattern(pattern: DestructuringPattern, supported: Set<Stmt | Expr>): void {
    for (const expression of patternExpressions(pattern)) {
        admitGeneratorExpression(expression, supported);
    }
}

export function admitLoopHead(head: ForEachStmt["head"], supported: Set<Stmt | Expr>): void {
    if (head.kind === "var") {
        for (const declaration of head.declarations) {
            if (declaration.init !== null) {
                admitGeneratorExpression(declaration.init, supported);
            }
        }
    } else if (head.kind === "pattern" || head.kind === "assignment-pattern") {
        admitPattern(head.pattern, supported);
    } else if (head.kind === "call") {
        admitGeneratorExpression(head, supported);
    }
}
