import type { BlockStmt } from "./syntax.js";
import type { Token } from "./lexer.js";

export function blockScopeSpan(
    node: BlockStmt,
    opening: Token,
    closingEnd: number | undefined,
    audit: boolean,
): { start: number; end: number } {
    if (node.auditEnd !== undefined) {
        if (!audit) {
            throw new Error("rejection-only block cannot supply executable scope metadata");
        }
        return { start: opening.start, end: node.auditEnd };
    }
    if (node.synthetic === "conditional-function") {
        const declaration = node.body[0];
        if (
            node.body.length !== 1 ||
            declaration.kind !== "function" ||
            declaration.source === null ||
            declaration.source.generator === true ||
            declaration.source.async === true
        ) {
            throw new Error("invalid conditional function block");
        }
        return { start: declaration.source.start, end: declaration.source.end };
    }
    if (closingEnd === undefined) {
        throw new Error("missing closing brace");
    }
    return { start: opening.start, end: closingEnd };
}

export function unmatchedClosingBrace(tokens: readonly Token[]): Token | null {
    let depth = 0;
    for (const token of tokens) {
        if (token.kind !== "punct") {
            continue;
        }
        if (token.text === "{") {
            depth++;
        } else if (token.text === "}") {
            if (depth === 0) {
                return token;
            }
            depth--;
        }
    }
    return null;
}
