export type SuperContext = "none" | "method" | "derived";
export type SourceText = { readonly text: string };
export type FunctionSource = {
    readonly source: SourceText;
    readonly start: number;
    readonly end: number;
    readonly method?: boolean;
    readonly name?: DeclarationSite;
    readonly generator?: boolean;
    readonly async?: boolean;
    readonly arrow?: boolean;
    readonly expressionBody?: boolean;
    readonly rest?: boolean;
    readonly bodyLoc?: Location;
};
export type Location = { line: number; column: number };
export type DeclarationSite = {
    readonly name: string;
    readonly start: number;
    readonly end: number;
    readonly loc: Readonly<Location>;
};
export type FormalParameter =
    | {
          readonly kind: "identifier";
          readonly site: DeclarationSite;
          readonly initializer: Expr | null;
      }
    | {
          readonly kind: "pattern";
          readonly pattern: ArrayPattern | ObjectPattern;
          readonly bindings: readonly DeclarationSite[];
          readonly initializer: Expr | null;
      };
export type AwaitExpr = { kind: "await"; loc: Location; value: Expr };
export type GeneratorYieldStmt = {
    kind: "yield";
    loc: Location;
    value: Expr | null;
    delegate?: true;
};
export type BlockStmt = {
    kind: "block";
    loc: Location;
    body: Stmt[];
    synthetic?: "conditional-function";
    // Explicit extent for rejection-only blocks whose braces are malformed.
    auditEnd?: number;
};
export type SwitchClause = {
    loc: Location;
    start: number;
    end: number;
    test: Expr | null;
    body: Stmt[];
};
export type CaseBlock = {
    loc: Location;
    start: number;
    end: number;
    clauses: SwitchClause[];
    body: Stmt[];
};
export type SwitchStmt = {
    kind: "switch";
    loc: Location;
    discriminant: Expr;
    caseBlock: CaseBlock;
};
export type CatchBindingPattern = {
    readonly pattern: ArrayPattern | ObjectPattern;
    readonly bindings: DeclarationSite[];
};
export type TryCatchStmt = {
    kind: "try-catch";
    loc: Location;
    block: BlockStmt;
    parameter: DeclarationSite | CatchBindingPattern | null;
    catchLoc: Location;
    catchStart: number;
    catchEnd: number;
    handler: BlockStmt;
};
export type TryFinallyStmt = {
    kind: "try-finally";
    loc: Location;
    body: BlockStmt | TryCatchStmt;
    finalizer: BlockStmt;
};
export type Diagnostic = {
    phase: "parse" | "runtime";
    name: string;
    message: string;
    loc: Location;
};
export type Argument = Expr | { kind: "spread"; loc: Location; expression: Expr };
export type ArrayElement = Argument | null;
export type ChainCallLink = { kind: "call"; loc: Location; optional: boolean; args: Argument[] };
export type ChainLink =
    | { kind: "member"; loc: Location; optional: boolean; key: Expr }
    | ChainCallLink;
export type ChainExpr = {
    kind: "chain";
    loc: Location;
    base: Expr;
    links: ChainLink[];
    suspends?: true;
};
export type ObjectProperty =
    | { kind: "data" | "get" | "set" | "prototype"; key: string | Expr; value: Expr }
    | { kind: "spread"; loc: Location; value: Expr };
export type PatternElement = { pattern: DestructuringPattern; initializer: Expr | null };
export type ArrayPattern = {
    kind: "array-pattern";
    loc: Location;
    elements: (PatternElement | null)[];
    rest: DestructuringPattern | null;
};
export type ObjectPattern = {
    kind: "object-pattern";
    loc: Location;
    properties: { key: Expr; computed?: true; element: PatternElement }[];
    rest: DestructuringPattern | null;
};
export type DestructuringPattern =
    | ArrayPattern
    | ObjectPattern
    | { kind: "binding"; loc: Location; site: DeclarationSite }
    | { kind: "target"; loc: Location; target: Expr; inferredName: string | null };
export type ClassFieldInitializer = {
    kind: "field-initializer";
    loc: Location;
    start: number;
    end: number;
    value: Expr;
};
export type ClassStaticBlock = {
    kind: "static-block";
    isStatic: true;
    loc: Location;
    start: number;
    end: number;
    body: Stmt[];
};
export type ClassInitializer = ClassFieldInitializer | ClassStaticBlock;
export type ClassElement =
    | {
          kind: "method" | "get" | "set";
          isStatic: boolean;
          key: Expr;
          value: Extract<Expr, { kind: "function" }>;
      }
    | { kind: "field"; isStatic: boolean; key: Expr; initializer: ClassFieldInitializer | null }
    | ClassStaticBlock;
export type ClassExpr = {
    kind: "class";
    loc: Location;
    source: SourceText;
    start: number;
    end: number;
    name: DeclarationSite | null;
    heritage: Expr | null;
    constructorMethod: Extract<Expr, { kind: "function" }> | null;
    elements: ClassElement[];
    suspends?: true;
};
export type ArrayExpr = { kind: "array"; loc: Location; elements: ArrayElement[]; suspends?: true };
export type DestructureExpr = {
    kind: "destructure";
    loc: Location;
    pattern: ArrayPattern | ObjectPattern;
    value: Expr;
    suspends?: true;
};
export type SuperCallExpr = {
    kind: "super-call";
    loc: Location;
    args: Argument[];
    suspends?: true;
};
export type SuperMemberExpr = { kind: "super-member"; loc: Location; key: Expr; suspends?: true };
export type UpdateExpr = {
    kind: "update";
    loc: Location;
    target: Expr;
    op: "++" | "--";
    prefix: boolean;
    suspends?: true;
};
export type CompoundExpr = {
    kind: "compound";
    loc: Location;
    target: Expr;
    value: Expr;
    op:
        | "+"
        | "-"
        | "*"
        | "/"
        | "%"
        | "**"
        | "&"
        | "|"
        | "^"
        | "<<"
        | ">>"
        | ">>>"
        | "&&"
        | "||"
        | "??";
    suspends?: true;
};
export type AssignExpr = {
    kind: "assign";
    loc: Location;
    target: Expr;
    value: Expr;
    suspends?: true;
};
export type ObjectExpr = {
    kind: "object";
    loc: Location;
    properties: ObjectProperty[];
    suspends?: true;
};
export type TemplateObjectExpr = {
    kind: "template-object";
    loc: Location;
    cooked: (string | null)[];
    raw: string[];
};
export type TemplateExpr = {
    kind: "template";
    loc: Location;
    strings: string[];
    expressions: Expr[];
    suspends?: true;
};
export type NewExpr = {
    kind: "new";
    loc: Location;
    callee: Expr;
    args: Argument[];
    suspends?: true;
};
export type ImportPhase = "evaluation" | "defer" | "source";
export type ImportCallExpr = {
    kind: "import-call";
    phase: ImportPhase;
    loc: Location;
    specifier: Expr;
    options: Expr | null;
    suspends?: true;
};
export type CallExpr = {
    kind: "call";
    tagged?: true;
    loc: Location;
    callee: Expr;
    args: Argument[];
    suspends?: true;
};
export type MemberExpr = { kind: "member"; loc: Location; base: Expr; key: Expr; suspends?: true };
export type UnaryExpr = {
    kind: "unary";
    loc: Location;
    op: string;
    operand: Expr;
    suspends?: true;
};
export type ConditionalExpr = {
    kind: "conditional";
    loc: Location;
    test: Expr;
    consequent: Expr;
    alternate: Expr;
    suspends?: true;
};
export type BinaryExpr = {
    kind: "binary";
    loc: Location;
    op: string;
    left: Expr;
    right: Expr;
    suspends?: true;
};
export type PrivateNameSyntax = {
    kind: "private-name";
    name: string;
    loc: Location;
    start: number;
    end: number;
};
export type PrivateInExpr = {
    kind: "private-in";
    loc: Location;
    name: PrivateNameSyntax;
    right: Expr;
    suspends?: true;
};
export type Expr =
    | PrivateNameSyntax
    | PrivateInExpr
    | AwaitExpr
    | GeneratorYieldStmt
    | { kind: "regexp"; loc: Location; pattern: string; flags: string }
    | ClassExpr
    | ChainExpr
    | DestructureExpr
    | ArrayExpr
    | { kind: "literal"; loc: Location; value: number | string | boolean | null }
    | { kind: "bigint"; loc: Location; value: string }
    | TemplateExpr
    | TemplateObjectExpr
    | { kind: "identifier"; loc: Location; name: string }
    | { kind: "this"; loc: Location }
    | { kind: "new-target"; loc: Location }
    | { kind: "import-meta"; loc: Location }
    | SuperCallExpr
    | SuperMemberExpr
    | UnaryExpr
    | BinaryExpr
    | AssignExpr
    | UpdateExpr
    | CompoundExpr
    | ConditionalExpr
    | MemberExpr
    | NewExpr
    | ImportCallExpr
    | CallExpr
    | {
          kind: "function";
          loc: Location;
          params: string[];
          body: Stmt[];
          readonly source: FunctionSource | null;
          readonly parameters?: readonly FormalParameter[];
      }
    | ObjectExpr;
export type VarStmt = {
    kind: "var";
    loc: Location;
    declarations: { name: string; init: Expr | null }[];
};
export type ForStmt = {
    kind: "for";
    loc: Location;
    initializer:
        | VarStmt
        | Extract<Stmt, { kind: "pattern-declaration" | "declaration-list" }>
        | Expr
        | null;
    test: Expr | null;
    update: Expr | null;
    body: Stmt;
};
export type ForLexicalStmt = {
    kind: "for-lexical";
    loc: Location;
    start: number;
    end: number;
    declarationKind: "let" | "const";
    bindings: {
        site: DeclarationSite;
        init: Expr | null;
        initializer: { start: number; end: number } | null;
    }[];
    initializer: DeclarationStmt;
    test: Expr | null;
    update: Expr | null;
    body: Stmt;
};
export type ForLexicalBinding = {
    disposal?: "sync" | "async";
    kind: "lexical";
    declarationKind: "let" | "const";
    site: DeclarationSite;
};
export type ForPatternBinding = {
    kind: "pattern";
    declarationKind: "let" | "const" | "var";
    pattern: ArrayPattern | ObjectPattern;
    sites: DeclarationSite[];
};
export type ForAssignmentPattern = {
    kind: "assignment-pattern";
    loc: Location;
    pattern: ArrayPattern | ObjectPattern;
};
export type ForEachStmt = {
    awaited?: true;
    kind: "for-of" | "for-in";
    loc: Location;
    start: number;
    end: number;
    head: VarStmt | Expr | ForLexicalBinding | ForPatternBinding | ForAssignmentPattern;
    iterable: Expr;
    body: Stmt;
};
export type Stmt =
    | { kind: "declaration-list"; loc: Location; declarations: Stmt[] }
    | GeneratorYieldStmt
    | { kind: "class-declaration"; loc: Location; value: ClassExpr }
    | VarStmt
    | {
          kind: "pattern-declaration";
          loc: Location;
          declarationKind: "let" | "const" | "var";
          pattern: ArrayPattern | ObjectPattern;
          init: Expr;
      }
    | ForStmt
    | ForLexicalStmt
    | ForEachStmt
    | { kind: "empty"; loc: Location }
    | { kind: "expression"; loc: Location; expression: Expr }
    | { kind: "labelled"; loc: Location; name: string; body: Stmt }
    | { kind: "let"; loc: Location; name: string; init: Expr | null }
    | { kind: "const"; loc: Location; name: string; init: Expr; disposal?: "sync" | "async" }
    | {
          kind: "function";
          loc: Location;
          name: string;
          params: string[];
          body: Stmt[];
          readonly source: FunctionSource | null;
          readonly parameters?: readonly FormalParameter[];
      }
    | BlockStmt
    | SwitchStmt
    | TryCatchStmt
    | TryFinallyStmt
    | { kind: "if"; loc: Location; test: Expr; consequent: Stmt; alternate: Stmt | null }
    | { kind: "with"; loc: Location; object: Expr; body: Stmt }
    | { kind: "while" | "do-while"; loc: Location; test: Expr; body: Stmt }
    | { kind: "return" | "throw"; loc: Location; value: Expr | null }
    | { kind: "break" | "continue"; loc: Location; readonly target?: string };

export type DeclarationStmt = Extract<
    Stmt,
    { kind: "let" | "const" | "var" | "pattern-declaration" | "declaration-list" }
>;
