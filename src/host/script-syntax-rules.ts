import type { SyntaxRule } from "../outcomes.js";

// Closed Script observation boundary, independent of the legacy parser route.
export function checkScriptSyntaxRule(ruleCode: SyntaxRule): void {
    if (
        ruleCode !== "declaration-statement" &&
        ruleCode !== "expression-syntax" &&
        ruleCode !== "pattern-syntax" &&
        ruleCode !== "token-syntax" &&
        ruleCode !== "grammar-syntax" &&
        ruleCode !== "control-flow" &&
        ruleCode !== "formal-parameters" &&
        ruleCode !== "class-definition" &&
        ruleCode !== "strict-legacy-escape" &&
        ruleCode !== "strict-legacy-number" &&
        ruleCode !== "strict-reserved-identifier" &&
        ruleCode !== "restricted-identifier" &&
        ruleCode !== "declaration-conflict" &&
        ruleCode !== "async-function-statement" &&
        ruleCode !== "return-outside-function" &&
        ruleCode !== "duplicate-block-lexical-function" &&
        ruleCode !== "duplicate-strict-parameter" &&
        ruleCode !== "assignment-target" &&
        ruleCode !== "lexical-declaration-statement" &&
        ruleCode !== "numeric-separator" &&
        ruleCode !== "regexp-literal" &&
        ruleCode !== "private-name"
    ) {
        throw new Error("unreviewed Script rule");
    }
}
