import type { ScriptSourceUnit, StrictnessMetadata } from "./script-metadata.js";
import type {
    DeclarationSite,
    Diagnostic,
    Location,
    Expr,
    Stmt,
    SourceText,
    ClassInitializer,
} from "./syntax.js";
import type { Rejection } from "./outcomes.js";

export type Declaration = {
    readonly id: number; // unit-local preorder, starting at 0
    readonly kind: "let" | "const" | "var" | "function" | "class";
    readonly site: DeclarationSite;
    readonly scope: number; // immediate syntactic scope
    readonly variableScope: number; // closest Script/function
    readonly functionScope: number | null; // declaration functions only
    readonly initializer: { readonly start: number; readonly end: number } | null;
};
export type DeclarationScope = {
    readonly id: number;
    readonly kind:
        | "script"
        | "function"
        | "block"
        | "catch"
        | "switch"
        | "for-of"
        | "for-in"
        | "for-lexical"
        | "class"
        | "field-initializer"
        | "static-block";
    readonly catchParameter: DeclarationSite | null;
    readonly catchBindings?: readonly DeclarationSite[];
    readonly parent: number | null;
    readonly start: number;
    readonly end: number;
    readonly strict: boolean;
    readonly formals: readonly DeclarationSite[]; // function only
    readonly lexicalDeclarations: readonly number[];
    readonly varDeclarations: readonly number[];
    readonly lexicalNames: readonly string[];
    readonly varNames: readonly string[]; // occurrence list, NOT deduplicated
};
export type PlannedFunction = {
    readonly scope: number;
    readonly declaration: number | null;
    readonly start: number;
    readonly end: number; // full function source
    readonly strictness: StrictnessMetadata;
};
export type DeclarationConflict = {
    readonly kind: "duplicate-lexical" | "lexical-var" | "formal-lexical";
    readonly scope: number;
    readonly first: DeclarationSite;
    readonly second: DeclarationSite;
};
export type ScriptDeclarationPlan = {
    readonly legacyBlockFunctions?: readonly number[];
    readonly kind: "complete";
    readonly goal: "Script";
    readonly unit: ScriptSourceUnit;
    readonly consumedUnits: number;
    readonly strictness: StrictnessMetadata;
    readonly scopes: readonly DeclarationScope[];
    readonly declarations: readonly Declaration[];
    readonly functions: readonly PlannedFunction[];
};
export type DeclarationPlanResult =
    | ScriptDeclarationPlan
    | {
          readonly kind: "conflict";
          readonly goal: "Script";
          readonly unit: ScriptSourceUnit;
          readonly consumedUnits: number;
          readonly conflict: DeclarationConflict;
          readonly diagnostic: Diagnostic;
      }
    | {
          readonly kind: "blocked";
          readonly goal: "Script";
          readonly unit: ScriptSourceUnit;
          readonly rejection: Rejection;
          readonly diagnostic: Diagnostic;
      };
// Internal parser/collector bridge. Ordinary plan callers receive no nodes.
export type DeclarationNodes = {
    argumentsScopes?: Set<number>;
    freeArguments?: Location[];
    assignmentNameEligible: Map<Expr, boolean>;
    source: SourceText;
    body: Stmt[];
    scopes: Map<number, { node: Stmt | Expr | ClassInitializer | null; body: Stmt[] }>;
    declarations: Map<number, { node: Stmt; initializer: Expr | null }>;
};
export type ParsedBinding = {
    site: DeclarationSite;
    init: Expr | null;
    initializer: { start: number; end: number } | null;
};

export type MutableScope = {
    id: number;
    kind:
        | "script"
        | "function"
        | "block"
        | "catch"
        | "switch"
        | "for-of"
        | "for-in"
        | "for-lexical"
        | "class"
        | "field-initializer"
        | "static-block";
    parent: number | null;
    catchParameter: DeclarationSite | null;
    catchBindings?: DeclarationSite[];
    start: number;
    end: number;
    strict: boolean;
    formals: DeclarationSite[];
    lexicalDeclarations: number[];
    varDeclarations: number[];
    lexicalNames: string[];
    varNames: string[];
};
