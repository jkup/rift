import type { Token } from "./lexer.js";
import type {
    ParsedBinding,
    NumericAssignmentCandidate,
    LexicalStatementCandidate,
} from "./script-declarations.js";
import type { ReturnCandidate } from "./parser.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { Rejection } from "./outcomes.js";
import type { Stmt, Location, Diagnostic } from "./syntax.js";

export type StructuralAudit =
    | "none"
    | "statement"
    | "expression"
    | "control"
    | "formal"
    | "parameter"
    | "numeric"
    | "lexical"
    | "separator"
    | "return"
    | "async-statement"
    | "assignment"
    | "reference"
    | "class"
    | "binding";
export type ParserPurpose =
    | "legacy"
    | "return-audit"
    | "declaration-plan"
    | "bounded-plan"
    | "bounded-statement-audit"
    | "bounded-expression-audit"
    | "bounded-control-audit"
    | "bounded-formal-audit"
    | "bounded-parameter-audit"
    | "bounded-numeric-assignment-audit"
    | "bounded-lexical-statement-audit"
    | "bounded-numeric-separator-audit"
    | "bounded-return-audit"
    | "bounded-async-statement-audit"
    | "bounded-assignment-audit"
    | "bounded-reference-audit"
    | "bounded-class-audit"
    | "bounded-binding-audit";

export function structuralParserPurpose(audit: StructuralAudit, bounded: boolean): ParserPurpose {
    switch (audit) {
        case "statement":
            return "bounded-statement-audit";
        case "expression":
            return "bounded-expression-audit";
        case "class":
            return "bounded-class-audit";
        case "reference":
            return "bounded-reference-audit";
        case "binding":
            return "bounded-binding-audit";
        case "assignment":
            return "bounded-assignment-audit";
        case "async-statement":
            return "bounded-async-statement-audit";
        case "return":
            return "bounded-return-audit";
        case "separator":
            return "bounded-numeric-separator-audit";
        case "lexical":
            return "bounded-lexical-statement-audit";
        case "numeric":
            return "bounded-numeric-assignment-audit";
        case "control":
            return "bounded-control-audit";
        case "formal":
            return "bounded-formal-audit";
        case "parameter":
            return "bounded-parameter-audit";
        case "none":
            return bounded ? "bounded-plan" : "declaration-plan";
    }
}

export type StructuralSource =
    | {
          kind: "parsed";
          body: Stmt[];
          tokens: Token[];
          bindings: Map<number, ParsedBinding[]>;
          numericCandidates: readonly NumericAssignmentCandidate[];
          lexicalCandidates: readonly LexicalStatementCandidate[];
          returnCandidates: readonly ReturnCandidate[];
          earlyErrorCandidates: readonly Location[];
          callTargetCandidates: readonly Location[];
      }
    | {
          kind: "blocked";
          goal: "Script";
          unit: ScriptSourceUnit;
          rejection: Rejection;
          diagnostic: Diagnostic;
      };
