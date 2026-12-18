import type { Parser } from "./parser.js";
import type { Expr, Location, SuperContext, Argument } from "./syntax.js";

export function parseSuperExpression(
    parser: Parser,
    loc: Location,
    superContext: SuperContext,
): Expr {
    const member = parser.at(".") || parser.at("[");
    if (!member && !parser.at("(") && parser.moduleSyntax !== null) {
        parser.grammarFailure("bare super is not an expression", loc, "parse.unexpected");
        return { kind: "literal", loc, value: null };
    }
    const invalid = member ? superContext === "none" : superContext !== "derived";
    if (invalid || (!member && !parser.at("("))) {
        if (member || parser.at("(")) {
            parser.expressionFailure("super call requires a derived constructor", loc);
        } else {
            parser.fail(
                { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
                "super call requires a derived constructor",
                loc,
            );
        }
        if (parser.error !== null) {
            return { kind: "literal", loc, value: null };
        }
    }
    if (member) {
        let key: Expr;
        if (parser.eat(".")) {
            const token = parser.take();
            if (token.kind !== "word") {
                parser.grammarFailure(
                    "expected super property name",
                    token.loc,
                    "parse.property-name",
                );
            }
            key = { kind: "literal", loc: token.loc, value: token.text };
        } else {
            parser.take();
            key = parser.expression(0);
            parser.expect("]");
        }
        return { kind: "super-member", loc, key };
    }
    parser.take();
    const args: Argument[] = [];
    if (!parser.at(")")) {
        do {
            args.push(parser.argument());
        } while (parser.error === null && parser.eat(",") && !parser.at(")"));
    }
    parser.expect(")");
    return { kind: "super-call", loc, args };
}
