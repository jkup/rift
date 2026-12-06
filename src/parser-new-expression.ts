import type { Parser } from "./parser.js";
import type { Expr, Argument, Location } from "./syntax.js";
import { propertyNameFailure } from "./parser-grammar-boundaries.js";

export function parseNewExpression(parser: Parser, loc: Location, allowIn: boolean): Expr {
    const first = parser.current();
    // Only primary/member syntax here; parentheses can contain calls.
    if (
        (first.kind === "word" || first.kind === "punct") &&
        ["-", "+", "!", "~", "delete", "typeof", "void", "++", "--"].includes(first.text)
    ) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            "unsupported constructor operand",
            first.loc,
        );
        return { kind: "literal", loc, value: null };
    }
    let callee = parser.primary(allowIn, false, false);
    if (callee.kind === "import-call" && !parser.isParenthesized(callee)) {
        parser.expressionFailure("import call is not a constructor operand", first.loc);
    }
    if (callee.kind === "super-call" && !parser.isParenthesized(callee)) {
        parser.expressionFailure("super call is not a constructor operand", first.loc);
    }
    while (parser.error === null) {
        if (parser.eat(".")) {
            const key = parser.take();
            if (
                key.kind !== "word" &&
                !(parser.privateSyntaxEnabled && key.kind === "private-identifier")
            ) {
                propertyNameFailure(parser, key, "parse.property-name");
            }
            callee = {
                kind: "member",
                loc: first.loc,
                base: callee,
                key:
                    key.kind === "private-identifier"
                        ? parser.privateName(key, true)
                        : { kind: "literal", loc: key.loc, value: key.text },
            };
        } else if (parser.eat("[")) {
            const key = parser.expression(0);
            parser.expect("]");
            callee = { kind: "member", loc: first.loc, base: callee, key };
        } else if (
            parser.current().kind === "template" ||
            parser.current().kind === "template-head"
        ) {
            callee = parser.taggedTemplate(callee);
        } else {
            break;
        }
    }
    if (parser.at("?.")) {
        parser.fail(
            { kind: "unsupported-syntax", capabilityCode: "parse.unexpected" },
            "optional constructor operand is unsupported",
            parser.current().loc,
        );
    }
    const args: Argument[] = [];
    if (parser.eat("(")) {
        if (!parser.at(")")) {
            do {
                args.push(parser.argument());
            } while (parser.error === null && parser.eat(",") && !parser.at(")"));
        }
        parser.expect(")");
    }
    return { kind: "new", loc, callee, args };
}
