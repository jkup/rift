import type { Expr } from "./syntax.js";
import type { PrivateSyntaxIssue } from "./private-syntax.js";
import type { Token } from "./lexer.js";
import type {
    ParsedBinding,
    NumericAssignmentCandidate,
    LexicalStatementCandidate,
} from "./script-declarations.js";
import type { ScriptSourceUnit } from "./script-metadata.js";
import type { ResourceOrigin, SyntaxCapability, Rejection } from "./outcomes.js";
import type { Stmt, Location, Diagnostic } from "./syntax.js";

export type StructuralAudit =
    | "none"
    | "token"
    | "grammar"
    | "statement"
    | "expression"
    | "pattern"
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
    | "bounded-token-audit"
    | "bounded-grammar-audit"
    | "bounded-statement-audit"
    | "bounded-expression-audit"
    | "bounded-pattern-audit"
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

export function auditsGrammar(purpose: ParserPurpose): boolean {
    return (
        purpose === "bounded-grammar-audit" ||
        purpose === "bounded-token-audit" ||
        purpose === "bounded-binding-audit"
    );
}

// The preparation-only grammar audit can combine covered rules. Public,
// specialized audits retain their narrower eligibility contracts.
export function auditsRule(purpose: ParserPurpose, specialized: ParserPurpose): boolean {
    return purpose === specialized || purpose === "bounded-grammar-audit";
}

export function structuralParserPurpose(audit: StructuralAudit, bounded: boolean): ParserPurpose {
    switch (audit) {
        case "grammar":
            return "bounded-grammar-audit";
        case "token":
            return "bounded-token-audit";
        case "statement":
            return "bounded-statement-audit";
        case "expression":
            return "bounded-expression-audit";
        case "pattern":
            return "bounded-pattern-audit";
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
          forInInitializerCandidates: readonly Location[];
          withCandidates: readonly Location[];
      }
    | {
          kind: "blocked";
          goal: "Script";
          unit: ScriptSourceUnit;
          rejection: Rejection;
          diagnostic: Diagnostic;
      };

// Internal structural evidence only: this entry point never returns an executable body.
export type ReturnCandidate = {
    readonly ruleCode: "return-outside-function";
    readonly loc: Location;
    readonly start: number;
    readonly end: number;
};
export type ReturnCoverage =
    | {
          readonly kind: "complete";
          readonly goal: "Script";
          readonly sourceUnits: number;
          readonly consumedUnits: number;
          readonly candidates: readonly ReturnCandidate[];
      }
    | {
          readonly kind: "blocked";
          readonly goal: "Script";
          readonly rejection:
              | { readonly kind: "unsupported-syntax"; readonly capabilityCode: SyntaxCapability }
              | ResourceOrigin;
          readonly loc: Location;
      };

type ObjectCoverEntry =
    | { kind: "data" | "method"; key: Expr; computed?: true; value: Expr }
    | { kind: "rest"; value: Expr };
export type ObjectCover = {
    entries: ObjectCoverEntry[];
    trailingComma: boolean;
    unsupported: { reason: Rejection; message: string; loc: Location } | null;
};

export type PrivateClassSyntaxResult =
    | { readonly kind: "valid" }
    | { readonly kind: "invalid"; readonly issue: PrivateSyntaxIssue }
    | { readonly kind: "blocked"; readonly diagnostic: Diagnostic; readonly rejection: Rejection };
