import type { Parser } from "./parser.js";
import type { Argument, Expr, Location } from "./syntax.js";

// Parse the suffix after ?. without losing calls, computed keys or template
// substitutions that must still be inspected during rejection-only auditing.
export function optionalChain(parser: Parser, base: Expr, loc: Location): Expr {
    if (parser.current().kind === "template" || parser.current().kind === "template-head") {
        parser.expressionFailure("expected optional property name", parser.current().loc, {
            kind: "unsupported-syntax",
            capabilityCode: "parse.property-name",
        });
        return parser.taggedTemplate(base);
    }
    if (parser.eat("(")) {
        const args: Argument[] = [];
        if (!parser.at(")")) {
            do {
                args.push(parser.argument());
            } while (parser.error === null && parser.eat(",") && !parser.at(")"));
        }
        parser.expect(")");
        return parser.chainLink(base, { kind: "call", loc, optional: true, args });
    }
    let key: Expr;
    if (parser.eat("[")) {
        key = parser.expression(0);
        parser.expect("]");
    } else {
        const token = parser.take();
        if (parser.privateSyntaxEnabled && token.kind === "private-identifier") {
            key = parser.privateName(token, true);
        } else {
            if (token.kind !== "word") {
                parser.fail(
                    { kind: "unsupported-syntax", capabilityCode: "parse.property-name" },
                    "expected optional property name",
                    token.loc,
                );
            }
            key = { kind: "literal", loc: token.loc, value: token.text };
        }
    }
    return parser.chainLink(base, { kind: "member", loc, optional: true, key });
}
