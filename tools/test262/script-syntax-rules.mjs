// Closed Script protocol rules; the historical v1 decoder keeps its own gate.
export const scriptSyntaxRules = [
    "return-outside-function",
    "duplicate-block-lexical-function",
    "duplicate-strict-parameter",
    "assignment-target",
    "lexical-declaration-statement",
    "numeric-separator",
    "regexp-literal",
    "private-name",
    "async-function-statement",
    "restricted-identifier",
    "strict-reserved-identifier",
    "strict-legacy-number",
    "strict-legacy-escape",
];
