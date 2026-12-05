import type { Parser } from "./parser.js";
import type { Location, Stmt, DeclarationSite, CatchBindingPattern } from "./syntax.js";
import type { ParsedBinding } from "./script-declarations.js";

export function parseTryStatement(parser: Parser, loc: Location): Stmt {
    const block = parser.statement();
    if (parser.at("finally") && block.kind === "block") {
        return parser.finishTry(loc, block);
    }
    const catchToken = parser.current();
    parser.expect("catch");
    let parameter: DeclarationSite | CatchBindingPattern | null = null;
    if (parser.eat("(")) {
        if (parser.at("[") || parser.at("{")) {
            const bindings: ParsedBinding[] = [];
            const pattern = parser.at("[")
                ? parser.arrayBindingPattern(bindings)
                : parser.objectBindingPattern(bindings);
            parameter = { pattern, bindings: bindings.map((binding) => binding.site) };
        } else {
            const token = parser.current();
            const name = parser.name();
            parameter = { name, start: token.start, end: token.end, loc: token.loc };
        }
        parser.expect(")");
    }
    const handler = parser.statement();
    if (block.kind !== "block" || handler.kind !== "block") {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.expected-token" },
            "try/catch requires blocks",
            loc,
        );
        return { kind: "empty", loc };
    }
    return parser.finishTry(loc, {
        kind: "try-catch",
        loc,
        block,
        handler,
        parameter,
        catchLoc: catchToken.loc,
        catchStart: catchToken.start,
        catchEnd: parser.token(parser.index - 1).end,
    });
}
