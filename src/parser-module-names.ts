import { expectGrammarWord } from "./parser-grammar-boundaries.js";
import type { Parser } from "./parser.js";
import type { Token } from "./lexer.js";
import type { DeclarationSite } from "./syntax.js";
import { isContextualIdentifier, isStrictReservedIdentifier } from "./identifier-names.js";

export function moduleBindingName(parser: Parser): DeclarationSite {
    const token = parser.take();
    if (!validModuleBinding(token)) {
        parser.grammarFailure(
            "invalid module binding: " + token.text,
            token.loc,
            "parse.binding-identifier",
        );
    }
    return { name: token.text, start: token.start, end: token.end, loc: token.loc };
}

export function validModuleBinding(token: Token): boolean {
    return (
        token.kind === "word" &&
        isContextualIdentifier(token.text, true, true, true) &&
        !isStrictReservedIdentifier(token.text) &&
        token.text !== "eval" &&
        token.text !== "arguments" &&
        token.text !== "let"
    );
}

export function moduleExportName(parser: Parser): Token {
    const token = parser.take();
    if (token.kind !== "word" && token.kind !== "string") {
        parser.grammarFailure("expected module import or export name", token.loc);
    } else if (token.kind === "string" && !wellFormedExportName(token.text)) {
        parser.grammarFailure("module export names cannot contain unpaired surrogates", token.loc);
    }
    return token;
}

function wellFormedExportName(name: string): boolean {
    for (let index = 0; index < name.length; index++) {
        const unit = name.charCodeAt(index);
        if (unit >= 0xdc00 && unit <= 0xdfff) {
            return false;
        }
        if (unit < 0xd800 || unit > 0xdbff) {
            continue;
        }
        index++;
        const next = name.charCodeAt(index);
        if (!(next >= 0xdc00 && next <= 0xdfff)) {
            return false;
        }
    }
    return true;
}

export function consumeModuleWord(parser: Parser, word: string): boolean {
    const token = parser.current();
    if (token.kind !== "word" || token.text !== word) {
        return false;
    }
    expectGrammarWord(parser, word);
    return true;
}
