import type { ModuleSyntax } from "./module-syntax.js";
import type { SuperContext } from "./syntax.js";
import type { Parser } from "./parser.js";
import {
    patternDeclaration,
    declarationStatement,
    type ParsedDeclarationList,
} from "./parser-declarations.js";
import type { ParsedBinding } from "./script-declarations.js";
import type { Stmt } from "./syntax.js";

// Resource bindings have const binding semantics, with an explicit disposal hint.
// Keep the hint on the executable declaration and loop head, never on expressions.
export function parseResourceDeclarationList(
    parser: Parser,
    allowIn: boolean,
    loopHead: boolean,
    asynchronous: boolean,
    superContext: SuperContext,
    module: ModuleSyntax | null,
): ParsedDeclarationList {
    const keyword = parser.take();
    const disposal = keyword.text === "await" ? "async" : "sync";
    if (disposal === "async") {
        parser.expect("using");
        const moduleBody = module !== null && parser.functions === 0 && superContext === "none";
        if (!asynchronous || (parser.functions === 0 && !moduleBody)) {
            parser.grammarFailure("await using requires an async body", keyword.loc);
        }
        if (moduleBody) {
            module.hasTopLevelAwait = true;
        }
    }
    const declarations: Stmt[] = [],
        bindings: ParsedBinding[] = [];
    do {
        const token = declarations.length === 0 ? keyword : parser.current();
        if (parser.at("{") || parser.at("[")) {
            parser.grammarFailure(
                "resource declarations cannot bind a pattern",
                parser.current().loc,
            );
            const names: ParsedBinding[] = [];
            const parsed = patternDeclaration(
                parser,
                "const",
                token,
                loopHead,
                declarations.length === 0,
                allowIn,
                names,
            );
            if (parsed.head !== null) {
                return parsed;
            }
            if (parsed.statement === null) {
                throw new Error("missing audited resource pattern");
            }
            parser.bindings.set(token.start, names);
            bindings.push(...names);
            declarations.push(parsed.statement);
            continue;
        }
        const binding = parser.binding(1, allowIn);
        parser.checkLexicalName(binding.site);
        parser.bindings.set(token.start, [binding]);
        bindings.push(binding);
        if (
            loopHead &&
            declarations.length === 0 &&
            binding.init === null &&
            (parser.at("of") || parser.at("in"))
        ) {
            if (parser.at("in")) {
                parser.grammarFailure("invalid resource loop binding", binding.site.loc);
            }
            return {
                declarationKind: "const",
                bindings,
                statement: null,
                head: { kind: "lexical", declarationKind: "const", disposal, site: binding.site },
            };
        }
        if (binding.init === null) {
            parser.grammarFailure("resource declaration requires an initializer", binding.site.loc);
            binding.init = { kind: "literal", loc: token.loc, value: null };
        }
        declarations.push({
            kind: "const",
            disposal,
            loc: token.loc,
            name: binding.site.name,
            init: binding.init,
        });
    } while (parser.error === null && parser.eat(","));
    return {
        declarationKind: "const",
        bindings,
        head: null,
        statement: declarationStatement(keyword, bindings, declarations, true),
    };
}

// ContainsUsing stops at nested scopes; only direct declarations are forbidden
// in ScriptBody and switch clauses. A loop owns its own resource lifetime.
export function containsResourceDeclaration(statement: Stmt): boolean {
    if (statement.kind === "const") {
        return statement.disposal !== undefined;
    }
    return (
        statement.kind === "declaration-list" &&
        statement.declarations.some(containsResourceDeclaration)
    );
}
