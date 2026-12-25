import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import { lineTerminatorBetween } from "./script-prologue.js";
import { isSuspendingGeneratorExpression } from "./suspending-syntax.js";
import type {
    AwaitExpr,
    GeneratorYieldStmt,
    Argument,
    DestructuringPattern,
    Expr,
    ForEachStmt,
    Stmt,
} from "./syntax.js";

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
        case "import-call":
            return node.options === null ? [node.specifier] : [node.specifier, node.options];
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
        case "import-call":
            node.suspends = true;
            break;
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
    } else if (head.kind === "call" || head.kind === "yield" || head.kind === "await") {
        // A direct yield or await is never a legal assignment target. Only a
        // rejection audit retains it here, so traverse its operand for that
        // audit without admitting suspended member targets for execution.
        admitGeneratorExpression(head, supported);
    }
}

export function admitSuspendingStatements(body: Stmt[]): Set<Stmt | Expr> {
    const supported = new Set<Stmt | Expr>();
    const pending = [...body];
    while (pending.length !== 0) {
        const statement = pending.pop()!;
        supported.add(statement);
        if (statement.kind === "class-declaration") {
            admitGeneratorExpression(statement.value, supported);
        } else if (statement.kind === "yield") {
            admitGeneratorExpression(statement, supported);
        } else if (statement.kind === "block") {
            pending.push(...statement.body);
        } else if (statement.kind === "declaration-list") {
            pending.push(...statement.declarations);
        } else if (statement.kind === "labelled") {
            pending.push(statement.body);
        } else if (statement.kind === "switch") {
            admitGeneratorExpression(statement.discriminant, supported);
            for (const clause of statement.caseBlock.clauses) {
                if (clause.test !== null) {
                    admitGeneratorExpression(clause.test, supported);
                }
                pending.push(...clause.body);
            }
        } else if (
            statement.kind === "while" ||
            statement.kind === "do-while" ||
            statement.kind === "with"
        ) {
            admitGeneratorExpression(
                statement.kind === "with" ? statement.object : statement.test,
                supported,
            );
            pending.push(statement.body);
        } else if (statement.kind === "for" || statement.kind === "for-lexical") {
            if (statement.kind === "for-lexical") {
                pending.push(statement.initializer);
            }
            if (statement.kind === "for" && statement.initializer !== null) {
                if (
                    statement.initializer.kind === "var" ||
                    statement.initializer.kind === "pattern-declaration" ||
                    statement.initializer.kind === "declaration-list"
                ) {
                    pending.push(statement.initializer);
                } else {
                    admitGeneratorExpression(statement.initializer, supported);
                }
            }
            if (statement.test !== null) {
                admitGeneratorExpression(statement.test, supported);
            }
            if (statement.update !== null) {
                admitGeneratorExpression(statement.update, supported);
            }
            pending.push(statement.body);
        } else if (statement.kind === "for-of" || statement.kind === "for-in") {
            admitGeneratorExpression(statement.iterable, supported);
            admitLoopHead(statement.head, supported);
            pending.push(statement.body);
        } else if (statement.kind === "try-finally") {
            pending.push(statement.body, statement.finalizer);
        } else if (statement.kind === "try-catch") {
            pending.push(statement.block, statement.handler);
            if (statement.parameter !== null && "pattern" in statement.parameter) {
                admitPattern(statement.parameter.pattern, supported);
            }
        } else if (statement.kind === "if") {
            admitGeneratorExpression(statement.test, supported);
            pending.push(statement.consequent);
            if (statement.alternate !== null) {
                pending.push(statement.alternate);
            }
        } else if (
            (statement.kind === "return" || statement.kind === "throw") &&
            statement.value !== null
        ) {
            admitGeneratorExpression(statement.value, supported);
        } else if (statement.kind === "pattern-declaration") {
            admitGeneratorExpression(statement.init, supported);
            admitPattern(statement.pattern, supported);
        } else if (
            (statement.kind === "let" || statement.kind === "const") &&
            statement.init !== null
        ) {
            admitGeneratorExpression(statement.init, supported);
        } else if (statement.kind === "var") {
            for (const declaration of statement.declarations) {
                if (declaration.init !== null) {
                    admitGeneratorExpression(declaration.init, supported);
                }
            }
        } else if (statement.kind === "expression") {
            const expression = statement.expression;
            admitGeneratorExpression(expression, supported);
        }
    }
    return supported;
}

// Arrow parameter covers use the enclosing expression grammar, but any await/yield
// they contain is an early error. Retain the AST for auditing and remove only these
// rejected parameter expressions from the enclosing body's execution admission.
export function takeParameterSuspension(
    awaits: AwaitExpr[],
    awaitStart: number,
    yields: GeneratorYieldStmt[],
    yieldStart: number,
): AwaitExpr | GeneratorYieldStmt | null {
    // ScriptC narrows indexed union reads past undefined. Check bounds before
    // reading either array rather than coalescing an out-of-bounds value.
    let first: AwaitExpr | GeneratorYieldStmt | null = null;
    if (awaitStart < awaits.length) {
        first = awaits[awaitStart];
    } else if (yieldStart < yields.length) {
        first = yields[yieldStart];
    }
    awaits.length = awaitStart;
    yields.length = yieldStart;
    return first;
}

export function unadmittedSuspension(
    body: Stmt[],
    awaits: AwaitExpr[],
    yields: GeneratorYieldStmt[],
): AwaitExpr | GeneratorYieldStmt | null {
    if (awaits.length === 0 && yields.length === 0) {
        return null;
    }
    const supported = admitSuspendingStatements(body);
    for (const expression of awaits) {
        if (!supported.has(expression)) {
            return expression;
        }
    }
    for (const expression of yields) {
        if (!supported.has(expression)) {
            return expression;
        }
    }
    return null;
}

export function parseGeneratorYield(
    parser: Parser,
    keyword: Token,
    allowIn: boolean,
): GeneratorYieldStmt {
    const loc = keyword.loc;
    const newline = lineTerminatorBetween(parser.source.text, keyword, parser.current());
    const delegate = !newline && parser.eat("*");
    const empty =
        (!delegate && newline) ||
        (!delegate && !allowIn && parser.at("in")) ||
        [";", "}", ")", "]", ",", ":"].includes(parser.current().text) ||
        parser.current().kind === "template-middle" ||
        parser.current().kind === "template-tail" ||
        parser.current().kind === "eof";
    if (delegate && empty) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            "yield delegation requires an operand",
            loc,
        );
    }
    const value = empty ? null : parser.expression(1, allowIn);
    const expression: GeneratorYieldStmt = {
        kind: "yield",
        loc,
        value,
        ...(delegate ? { delegate: true as const } : {}),
    };
    return expression;
}
