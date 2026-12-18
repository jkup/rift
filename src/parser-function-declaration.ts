import type { Parser } from "./parser.js";
import type { Stmt, Location, FunctionSource } from "./syntax.js";
export function parseFunctionDeclaration(
    parser: Parser,
    loc: Location,
    start: number,
    asynchronous: boolean,
    structural: boolean,
    bounded: boolean,
): Stmt {
    const generator = structural && parser.eat("*");
    const token = parser.current();
    if (bounded && parser.at("(")) {
        parser.grammarFailure("function declarations require a name", token.loc);
        const fn = parser.functionTail(loc, start, "none", generator, asynchronous);
        const source = asynchronous ? { ...fn.source, async: true } : fn.source;
        return {
            kind: "expression",
            loc,
            expression: {
                kind: "function",
                loc,
                params: fn.params,
                parameters: fn.parameters,
                body: fn.body,
                source,
            },
        };
    }
    const name = parser.name();
    if (structural) {
        parser.bindings.set(start, [
            {
                site: { name, start: token.start, end: token.end, loc: token.loc },
                init: null,
                initializer: null,
            },
        ]);
    }
    const fn = parser.functionTail(loc, start, "none", generator, asynchronous);
    const source: FunctionSource = asynchronous ? { ...fn.source, async: true } : fn.source;
    return {
        kind: "function",
        loc,
        name,
        params: fn.params,
        parameters: fn.parameters,
        body: fn.body,
        source,
    };
}
