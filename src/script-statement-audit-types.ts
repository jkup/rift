import type { Location, Diagnostic } from "./syntax.js";
import type { Rejection } from "./outcomes.js";

export type LexicalStatementContext =
    | "if-consequent"
    | "if-alternate"
    | "while-body"
    | "do-while-body"
    | "with-body"
    | "for-body";
export type LexicalStatementCandidate = {
    readonly ruleCode: "lexical-declaration-statement";
    readonly context: LexicalStatementContext;
    readonly keyword: {
        readonly text: "let";
        readonly start: number;
        readonly end: number;
        readonly loc: Location;
    };
};
export type LexicalStatementAudit =
    | {
          readonly kind: "eligible";
          readonly sourceUnits: number;
          readonly consumedUnits: number;
          readonly candidates: readonly LexicalStatementCandidate[];
      }
    | { readonly kind: "none"; readonly sourceUnits: number; readonly consumedUnits: number }
    | {
          readonly kind: "blocked";
          readonly reason: "grammar-or-resource" | "scope-restriction" | "other-conflict";
          readonly diagnostic: Diagnostic;
          readonly rejection: Rejection | null;
      };
