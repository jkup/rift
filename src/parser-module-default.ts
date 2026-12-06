import type { Parser } from "./parser.js";
import type { ModuleSyntax } from "./module-syntax.js";
import type { Stmt, DeclarationSite, FunctionSource, Expr } from "./syntax.js";
import type { Token } from "./lexer.js";
import { moduleBindingName } from "./parser-module-names.js";

export function parseModuleDefault(parser: Parser, module: ModuleSyntax): Stmt {
    const keyword = parser.take();
    const first = parser.current();
    const next = parser.token(parser.index + 1);
    const asynchronous =
        parser.at("async") &&
        next.kind === "word" &&
        next.escaped !== true &&
        next.text === "function" &&
        first.loc.line === next.loc.line;
    if (parser.at("function") || asynchronous) {
        return defaultFunction(parser, module, first, asynchronous);
    }
    if (parser.at("class")) {
        const value = parser.primary(true);
        if (value.kind !== "class") {
            throw new Error("default class parser invariant");
        }
        if (value.name !== null) {
            module.exports.push({
                kind: "local",
                exportName: "default",
                localName: value.name.name,
                loc: keyword.loc,
            });
            return { kind: "class-declaration", loc: value.loc, value };
        }
        return defaultValue(parser, module, keyword, first, value);
    }
    const value = parser.expression(1);
    const statement = defaultValue(parser, module, keyword, first, value);
    parser.statementTerminator();
    return statement;
}

function defaultFunction(
    parser: Parser,
    module: ModuleSyntax,
    first: Token,
    asynchronous: boolean,
): Stmt {
    parser.take();
    if (asynchronous) {
        parser.take();
    }
    const generator = parser.eat("*");
    const site: DeclarationSite = parser.at("(")
        ? { name: "*default*", start: first.start, end: first.end, loc: first.loc }
        : moduleBindingName(parser);
    const fn = parser.functionTail(first.loc, first.start, "none", generator, asynchronous);
    const source: FunctionSource = asynchronous ? { ...fn.source, async: true } : fn.source;
    parser.bindings.set(first.start, [{ site, init: null, initializer: null }]);
    module.exports.push({
        kind: "local",
        exportName: "default",
        localName: site.name,
        loc: first.loc,
    });
    return {
        kind: "function",
        loc: first.loc,
        name: site.name,
        params: fn.params,
        parameters: fn.parameters,
        body: fn.body,
        source,
    };
}

function defaultValue(
    parser: Parser,
    module: ModuleSyntax,
    keyword: Token,
    first: Token,
    value: Expr,
): Stmt {
    // The specification's inaccessible *default* binding uses the existing
    // lexical initialization machinery without rewriting the guest's source.
    const site: DeclarationSite = {
        name: "*default*",
        start: keyword.start,
        end: keyword.end,
        loc: keyword.loc,
    };
    parser.bindings.set(keyword.start, [
        {
            site,
            init: value,
            initializer: { start: first.start, end: parser.token(parser.index - 1).end },
        },
    ]);
    module.exports.push({
        kind: "local",
        exportName: "default",
        localName: site.name,
        loc: keyword.loc,
    });
    return { kind: "const", loc: keyword.loc, name: site.name, init: value };
}
