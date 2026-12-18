import type { VarStmt } from "./syntax.js";
import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { ParsedBinding } from "./script-declarations.js";
import type { DeclarationStmt, Expr, ForEachStmt, Location, Stmt } from "./syntax.js";
import { lineTerminatorBetween } from "./script-prologue.js";

export function resourceDeclarationAhead(parser: Parser, loopHead = false): boolean {
    let index = parser.index;
    if (parser.at("await")) {
        index++;
        if (
            lineTerminatorBetween(parser.source.text, parser.token(index - 1), parser.token(index))
        ) {
            return false;
        }
    }
    const keyword = parser.token(index);
    if (keyword.kind !== "word" || keyword.text !== "using" || keyword.escaped === true) {
        return false;
    }
    const name = parser.token(index + 1);
    if (name.text === "in" || name.text === "instanceof") {
        return false;
    }
    if (
        loopHead &&
        parser.at("using") &&
        name.text === "of" &&
        parser.token(index + 2).text !== "="
    ) {
        return false;
    }
    return (
        (name.kind === "word" ||
            name.text === "{" ||
            (name.text === "[" && parser.token(index + 2).text === "]")) &&
        !lineTerminatorBetween(parser.source.text, keyword, name)
    );
}

export type ParsedDeclarationList = {
    declarationKind: "let" | "const" | "var";
    statement: DeclarationStmt | null;
    bindings: ParsedBinding[];
    head: ForEachStmt["head"] | null;
};

// Rejection-only traversal: a classic loop retains every declaration and expression,
// with the same lexical/variable scope boundary as the invalid for-in/of head.
export function declarationLoopAudit(
    declaration: ParsedDeclarationList,
    loc: Location,
    start: number,
    end: number,
    test: Expr,
    body: Stmt,
): Stmt {
    const initializer = declaration.statement;
    if (initializer === null) {
        throw new Error("missing audited loop declaration");
    }
    if (declaration.declarationKind !== "var") {
        return {
            kind: "for-lexical",
            loc,
            start,
            end,
            declarationKind: declaration.declarationKind,
            bindings: declaration.bindings,
            initializer,
            test,
            update: null,
            body,
        };
    }
    if (initializer.kind === "const" || initializer.kind === "let") {
        throw new Error("invalid var loop declaration");
    }
    return { kind: "for", loc, initializer, test, update: null, body };
}

export function declarationStatement(
    keyword: Token,
    bindings: ParsedBinding[],
    declarations: Stmt[],
    hasPattern: boolean,
): DeclarationStmt {
    if (keyword.text === "var" && !hasPattern) {
        return {
            kind: "var",
            loc: keyword.loc,
            declarations: bindings.map((binding) => ({
                name: binding.site.name,
                init: binding.init,
            })),
        };
    }
    const first = declarations[0];
    if (
        first.kind !== "let" &&
        first.kind !== "const" &&
        first.kind !== "var" &&
        first.kind !== "pattern-declaration"
    ) {
        throw new Error("invalid declaration node");
    }
    return declarations.length === 1
        ? first
        : { kind: "declaration-list", loc: keyword.loc, declarations };
}

export function parseDeclarationList(
    parser: Parser,
    allowIn: boolean,
    loopHead: boolean,
): ParsedDeclarationList {
    const keyword = parser.take(),
        kind = keyword.text;
    if (kind !== "let" && kind !== "const" && kind !== "var") {
        throw new Error("invalid declaration kind");
    }
    const declarations: Stmt[] = [],
        allBindings: ParsedBinding[] = [];
    let hasPattern = false;
    do {
        const token = declarations.length === 0 ? keyword : parser.current();
        const bindings: ParsedBinding[] = [];
        if (parser.at("[") || parser.at("{")) {
            hasPattern = true;
            const parsed = patternDeclaration(
                parser,
                kind,
                token,
                loopHead,
                declarations.length === 0,
                allowIn,
                bindings,
            );
            if (parsed.head !== null) {
                return parsed;
            }
            if (parsed.statement === null) {
                throw new Error("missing pattern declaration");
            }
            declarations.push(parsed.statement);
        } else {
            const binding = parser.binding(1, allowIn);
            bindings.push(binding);
            if (kind !== "var") {
                parser.checkLexicalName(binding.site);
            }
            if (
                loopHead &&
                declarations.length === 0 &&
                (binding.init === null || (kind === "var" && parser.at("in"))) &&
                (parser.at("in") || parser.at("of"))
            ) {
                const head: ForEachStmt["head"] =
                    kind === "var"
                        ? {
                              kind: "var",
                              loc: keyword.loc,
                              declarations: [{ name: binding.site.name, init: binding.init }],
                          }
                        : { kind: "lexical", declarationKind: kind, site: binding.site };
                parser.bindings.set(keyword.start, bindings);
                if (binding.init !== null) {
                    parser.forInInitializerCandidates.push(keyword.loc);
                }
                return { declarationKind: kind, statement: null, bindings, head };
            }
            if (kind === "const") {
                if (binding.init === null) {
                    parser.grammarFailure("const requires an initializer", token.loc);
                    binding.init = { kind: "literal", loc: token.loc, value: null };
                }
                declarations.push({
                    kind: "const",
                    loc: token.loc,
                    name: binding.site.name,
                    init: binding.init,
                });
            } else if (kind === "let") {
                declarations.push({
                    kind: "let",
                    loc: token.loc,
                    name: binding.site.name,
                    init: binding.init,
                });
            } else {
                declarations.push({
                    kind: "var",
                    loc: token.loc,
                    declarations: [{ name: binding.site.name, init: binding.init }],
                });
            }
        }
        parser.bindings.set(token.start, bindings);
        allBindings.push(...bindings);
    } while (parser.error === null && parser.eat(","));
    if (kind === "var" && !hasPattern) {
        parser.bindings.set(keyword.start, allBindings);
    }
    const statement = declarationStatement(keyword, allBindings, declarations, hasPattern);
    return { declarationKind: kind, statement, bindings: allBindings, head: null };
}

export function patternDeclaration(
    parser: Parser,
    kind: "let" | "const" | "var",
    token: Token,
    loopHead: boolean,
    first: boolean,
    allowIn: boolean,
    bindings: ParsedBinding[],
): ParsedDeclarationList {
    const pattern = parser.at("[")
        ? parser.arrayBindingPattern(bindings)
        : parser.objectBindingPattern(bindings);
    if (kind !== "var") {
        for (const binding of bindings) {
            parser.checkLexicalName(binding.site);
        }
    }
    if (loopHead && first && (parser.at("in") || parser.at("of"))) {
        return {
            declarationKind: kind,
            statement: null,
            bindings,
            head: {
                kind: "pattern",
                declarationKind: kind,
                pattern,
                sites: bindings.map((binding) => binding.site),
            },
        };
    }
    const initialized = parser.eat("=");
    if (!initialized) {
        parser.grammarFailure("binding pattern requires an initializer", parser.current().loc);
    }
    const initializerStart = parser.current().start;
    const init: Expr = initialized
        ? parser.expression(1, allowIn)
        : { kind: "literal", loc: token.loc, value: null };
    for (const binding of bindings) {
        binding.init = init;
        binding.initializer = initialized
            ? {
                  start: initializerStart,
                  end: parser.tokens[parser.index - 1].end,
              }
            : null;
    }
    return {
        declarationKind: kind,
        bindings,
        head: null,
        statement: {
            kind: "pattern-declaration",
            loc: token.loc,
            declarationKind: kind,
            pattern,
            init,
        },
    };
}

export function parseLetExpressionStatement(parser: Parser, bounded: boolean): Stmt | null {
    if (!bounded || !parser.at("let")) {
        return null;
    }
    const keyword = parser.current(),
        next = parser.token(parser.index + 1);
    // A Statement slot admits `let` as an expression across a newline.
    // Only `let [` is excluded by ExpressionStatement's lookahead rule.
    if (next.text === "[" || !lineTerminatorBetween(parser.source.text, keyword, next)) {
        return null;
    }
    const expression = parser.expression(0);
    parser.statementTerminator();
    return { kind: "expression", loc: keyword.loc, expression };
}

export function parseVarDeclaration(parser: Parser, allowIn: boolean): VarStmt {
    const token = parser.take();
    const bindings: ParsedBinding[] = [];
    do {
        bindings.push(parser.binding(1, allowIn));
    } while (parser.error === null && parser.eat(","));
    parser.bindings.set(token.start, bindings);
    return {
        kind: "var",
        loc: token.loc,
        declarations: bindings.map((binding) => ({
            name: binding.site.name,
            init: binding.init,
        })),
    };
}
