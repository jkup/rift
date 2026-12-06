import type {
    RegExpAtom,
    RegExpClassPart,
    RegExpDisjunction,
    RegExpPattern,
    RegExpTerm,
} from "./regexp-pattern.js";
import { type OperationContext, type ThrowCompletion } from "../runtime.js";
import { stringUpperCase } from "../strings.js";
import type { Location } from "../syntax.js";
import { simpleCaseFold } from "../unicode/unicode-case-fold.js";
import { compileClassSet, type CompiledClassSet } from "./regexp-class-set.js";

export const MAX_FOLDED_RANGE_SIZE = 256;

export type RegExpMatchFlags = { ignoreCase: boolean; multiline: boolean; dotAll: boolean };
export type Instruction =
    | { kind: "class-set"; program: CompiledClassSet }
    | { kind: "character"; value: number; ignoreCase: boolean; backward: boolean }
    | { kind: "dot"; dotAll: boolean; backward: boolean }
    | { kind: "backreference"; index: number; ignoreCase: boolean; backward: boolean }
    | { kind: "named-backreference"; indices: number[]; ignoreCase: boolean; backward: boolean }
    | { kind: "lookaround"; negative: boolean; end: number }
    | { kind: "lookaround-end" }
    | {
          kind: "class";
          parts: RegExpClassPart[];
          inverted: boolean;
          folded: Set<number> | null;
          ignoreCase: boolean;
          backward: boolean;
      }
    | {
          kind: "assertion";
          name: "start" | "end" | "word" | "notWord";
          ignoreCase: boolean;
          multiline: boolean;
      }
    | { kind: "count-reset"; slot: number }
    | { kind: "repeat"; slot: number; min: number; max: number | null; exit: number; lazy: boolean }
    | { kind: "repeat-end"; slot: number; min: number; target: number }
    | { kind: "split"; first: number; second: number }
    | { kind: "jump"; target: number }
    | { kind: "save"; slot: number }
    | { kind: "clear"; from: number; to: number }
    | { kind: "mark"; slot: number }
    | { kind: "progress"; slot: number }
    | { kind: "match" };
export type RegExpProgram = {
    instructions: Instruction[];
    captures: number;
    names: RegExpPattern["names"];
    marks: number;
    flags: RegExpMatchFlags;
    unicode: boolean;
};
export type RegExpCompileResult =
    | { kind: "ready"; program: RegExpProgram }
    | { kind: "abrupt"; completion: ThrowCompletion };
export type RegExpMatchResult =
    | { kind: "match"; start: number; end: number; captures: number[] }
    | { kind: "no-match" }
    | { kind: "abrupt"; completion: ThrowCompletion };

export function canonicalize(code: number, unicode: boolean): number {
    if (unicode) {
        return simpleCaseFold(code);
    }
    const upper = stringUpperCase(String.fromCharCode(code));
    if (upper.length !== 1) {
        return code;
    }
    const result = upper.charCodeAt(0);
    return code >= 128 && result < 128 ? code : result;
}

class PatternCompiler {
    private instructions: Instruction[] = [];
    private marks = 0;
    private names: RegExpPattern["names"] = [];
    private failure: ThrowCompletion | null = null;
    constructor(
        private readonly flags: RegExpMatchFlags,
        private readonly context: OperationContext,
        private readonly loc: Location,
        private readonly unicode: boolean,
    ) {}

    compile(pattern: RegExpPattern): RegExpCompileResult {
        this.names = pattern.names;
        this.disjunction(pattern.body, this.flags, false);
        this.emit({ kind: "match" });
        return this.failure === null
            ? {
                  kind: "ready",
                  program: {
                      instructions: this.instructions,
                      captures: pattern.captures,
                      names: this.names,
                      marks: this.marks,
                      flags: this.flags,
                      unicode: this.unicode,
                  },
              }
            : { kind: "abrupt", completion: this.failure };
    }
    private tick(): boolean {
        if (this.failure !== null) {
            return false;
        }
        const result = this.context.tick(this.loc);
        if (result.type === "throw") {
            this.failure = result;
            return false;
        }
        return true;
    }
    private emit(instruction: Instruction): number {
        const index = this.instructions.length;
        if (this.tick()) {
            this.instructions.push(instruction);
        }
        return index;
    }
    private disjunction(body: RegExpDisjunction, flags: RegExpMatchFlags, backward: boolean): void {
        const exits: { kind: "jump"; target: number }[] = [];
        for (let i = 0; i < body.alternatives.length && this.failure === null; i++) {
            const split = {
                kind: "split" as const,
                first: this.instructions.length + 1,
                second: 0,
            };
            if (i + 1 < body.alternatives.length) {
                this.emit(split);
            }
            const terms = body.alternatives[i];
            for (let j = 0; j < terms.length && this.failure === null; j++) {
                this.term(terms[backward ? terms.length - 1 - j : j], flags, backward);
            }
            if (i + 1 < body.alternatives.length) {
                const exit = { kind: "jump" as const, target: 0 };
                this.emit(exit);
                exits.push(exit);
                split.second = this.instructions.length;
            }
        }
        for (const exit of exits) {
            exit.target = this.instructions.length;
        }
    }
    private iteration(term: RegExpTerm, flags: RegExpMatchFlags, backward: boolean): void {
        if (!this.tick()) {
            return;
        }
        if (term.captureFrom <= term.captureTo) {
            this.emit({ kind: "clear", from: term.captureFrom * 2, to: term.captureTo * 2 + 1 });
        }
        this.atom(term.atom, flags, backward);
    }
    private countedTerm(term: RegExpTerm, flags: RegExpMatchFlags, backward: boolean): void {
        const slot = this.marks;
        this.marks += 2; // Completed iterations and the current iteration's starting position.
        this.emit({ kind: "count-reset", slot });
        const target = this.instructions.length;
        const repeat = {
            kind: "repeat" as const,
            slot,
            min: term.min,
            max: term.max,
            exit: 0,
            lazy: term.lazy,
        };
        this.emit(repeat);
        this.iteration(term, flags, backward);
        this.emit({ kind: "repeat-end", slot, min: term.min, target });
        repeat.exit = this.instructions.length;
    }
    private term(term: RegExpTerm, flags: RegExpMatchFlags, backward: boolean): void {
        // Small repeats retain their straight-line instructions. Large bounds must
        // not expand the program or spend execution budgets before matching begins.
        if (term.min > 8 || (term.max !== null && term.max > 8)) {
            this.countedTerm(term, flags, backward);
            return;
        }
        for (let i = 0; i < term.min && this.failure === null; i++) {
            this.iteration(term, flags, backward);
        }
        if (this.failure !== null || term.max === term.min) {
            return;
        }
        const slot = this.marks++;
        const exits: { kind: "split"; first: number; second: number }[] = [];
        const count = term.max === null ? 1 : term.max - term.min;
        for (let i = 0; i < count && this.failure === null; i++) {
            const start = this.instructions.length;
            const split = { kind: "split" as const, first: start + 1, second: 0 };
            this.emit(split);
            exits.push(split);
            this.emit({ kind: "mark", slot });
            this.iteration(term, flags, backward);
            // Optional empty iterations fail, including their capture changes (RepeatMatcher).
            this.emit({ kind: "progress", slot });
            if (term.max === null) {
                this.emit({ kind: "jump", target: start });
            }
        }
        for (const split of exits) {
            split.second = this.instructions.length;
            if (term.lazy) {
                const body = split.first;
                split.first = split.second;
                split.second = body;
            }
        }
    }
    private foldedClass(parts: RegExpClassPart[], ignoreCase: boolean): Set<number> | null {
        if (!ignoreCase) {
            return null;
        }
        const folded = new Set<number>();
        for (const part of parts) {
            if (!this.tick()) {
                return folded;
            }
            if (
                part.kind !== "range" ||
                (this.unicode && part.to - part.from >= MAX_FOLDED_RANGE_SIZE)
            ) {
                continue;
            }
            for (let code = part.from; code <= part.to; code++) {
                if (!this.tick()) {
                    return folded;
                }
                folded.add(canonicalize(code, this.unicode));
            }
        }
        return folded;
    }
    private characterClass(
        atom: Extract<RegExpAtom, { kind: "class" }>,
        flags: RegExpMatchFlags,
        backward: boolean,
    ): void {
        const folded = this.foldedClass(atom.parts, flags.ignoreCase);
        this.emit({
            kind: "class",
            parts: atom.parts,
            inverted: atom.inverted,
            folded,
            ignoreCase: flags.ignoreCase,
            backward,
        });
    }
    private atom(atom: RegExpAtom, flags: RegExpMatchFlags, backward: boolean): void {
        if (this.failure !== null) {
            return;
        }
        if (atom.kind === "group") {
            if (atom.index !== 0) {
                this.emit({ kind: "save", slot: atom.index * 2 + (backward ? 1 : 0) });
            }
            this.disjunction(atom.body, flags, backward);
            if (atom.index !== 0) {
                this.emit({ kind: "save", slot: atom.index * 2 + (backward ? 0 : 1) });
            }
        } else if (atom.kind === "modifiers") {
            const scoped = {
                ignoreCase:
                    atom.add.includes("i") || (flags.ignoreCase && !atom.remove.includes("i")),
                multiline:
                    atom.add.includes("m") || (flags.multiline && !atom.remove.includes("m")),
                dotAll: atom.add.includes("s") || (flags.dotAll && !atom.remove.includes("s")),
            };
            this.disjunction(atom.body, scoped, backward);
        } else if (atom.kind === "lookaround") {
            const assertion = { kind: "lookaround" as const, negative: atom.negative, end: 0 };
            this.emit(assertion);
            this.disjunction(atom.body, flags, atom.backward);
            this.emit({ kind: "lookaround-end" });
            assertion.end = this.instructions.length;
        } else if (atom.kind === "named-backreference") {
            const indices: number[] = [];
            for (const capture of this.names) {
                if (!this.tick()) {
                    return;
                }
                if (capture.name === atom.name) {
                    indices.push(capture.index);
                }
            }
            if (indices.length === 0) {
                throw new Error("unresolved RegExp capture name");
            }
            this.emit({
                kind: "named-backreference",
                indices,
                ignoreCase: flags.ignoreCase,
                backward,
            });
        } else if (atom.kind === "character") {
            this.emit({
                kind: "character",
                value: flags.ignoreCase ? canonicalize(atom.value, this.unicode) : atom.value,
                ignoreCase: flags.ignoreCase,
                backward,
            });
        } else if (atom.kind === "class-set") {
            const compiled = compileClassSet(
                atom.set,
                flags.ignoreCase,
                backward,
                this.context,
                this.loc,
            );
            if (compiled.kind === "abrupt") {
                this.failure = compiled.completion;
                return;
            }
            this.emit({ kind: "class-set", program: compiled.program });
        } else if (atom.kind === "class") {
            this.characterClass(atom, flags, backward);
        } else if (atom.kind === "dot") {
            this.emit({ kind: "dot", dotAll: flags.dotAll, backward });
        } else if (atom.kind === "backreference") {
            this.emit({
                kind: "backreference",
                index: atom.index,
                ignoreCase: flags.ignoreCase,
                backward,
            });
        } else {
            this.emit({
                kind: "assertion",
                name: atom.name,
                ignoreCase: flags.ignoreCase,
                multiline: flags.multiline,
            });
        }
    }
}

export function compileRegExpPattern(
    pattern: RegExpPattern,
    flags: RegExpMatchFlags,
    context: OperationContext,
    loc: Location,
    unicode = false,
): RegExpCompileResult {
    return new PatternCompiler(flags, context, loc, unicode).compile(pattern);
}
