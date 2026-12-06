import {
    canonicalize,
    MAX_FOLDED_RANGE_SIZE,
    type Instruction,
    type RegExpProgram,
    type RegExpMatchResult,
} from "./regexp-program.js";
export { compileRegExpPattern } from "./regexp-program.js";
export type {
    RegExpProgram,
    RegExpMatchFlags,
    RegExpCompileResult,
    RegExpMatchResult,
} from "./regexp-program.js";
import { matchClassSet, type CompiledClassSet } from "./regexp-class-set.js";
import { type OperationContext, type ThrowCompletion } from "../runtime.js";
import { isStringWhitespace } from "../strings.js";
import type { Location } from "../syntax.js";
import { simpleCaseFold } from "../unicode/unicode-case-fold.js";
import {
    propertyContains,
    foldedPropertyContains,
    foldedRangeContains,
} from "../unicode/unicode-properties.js";

function word(code: number): boolean {
    return (
        (code >= 48 && code <= 57) ||
        (code >= 65 && code <= 90) ||
        (code >= 97 && code <= 122) ||
        code === 95
    );
}
function lineTerminator(code: number): boolean {
    return code === 10 || code === 13 || code === 0x2028 || code === 0x2029;
}
type MatchState = { pc: number; position: number; captures: number[]; marks: number[] };
type Checkpoint = { pc: number; position: number; changes: number };
type RegisterChange = { capture: boolean; slot: number; previous: number };
type AssertionFrame = { resume: Checkpoint; backtrackDepth: number; negative: boolean };

class PatternMatcher {
    private failure: ThrowCompletion | null = null;
    private changes: RegisterChange[] = [];
    constructor(
        private readonly program: RegExpProgram,
        private readonly input: string,
        private readonly context: OperationContext,
        private readonly loc: Location,
    ) {}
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
    private checkpoint(pc: number, position: number): Checkpoint {
        return { pc, position, changes: this.changes.length };
    }
    private write(state: MatchState, capture: boolean, slot: number, value: number): void {
        const registers = capture ? state.captures : state.marks;
        if (registers[slot] !== value) {
            this.changes.push({ capture, slot, previous: registers[slot] });
            registers[slot] = value;
        }
    }
    private restore(state: MatchState, checkpoint: Checkpoint): void {
        while (this.changes.length > checkpoint.changes && this.tick()) {
            const change = this.changes.pop();
            if (change === undefined) {
                throw new Error("RegExp register journal invariant");
            }
            const registers = change.capture ? state.captures : state.marks;
            registers[change.slot] = change.previous;
        }
        state.pc = checkpoint.pc;
        state.position = checkpoint.position;
    }
    private codePoint(index: number): number {
        const lead = this.input.charCodeAt(index),
            trail = this.input.charCodeAt(index + 1);
        return lead >= 0xd800 && lead <= 0xdbff && trail >= 0xdc00 && trail <= 0xdfff
            ? 0x10000 + (lead - 0xd800) * 1024 + trail - 0xdc00
            : lead;
    }
    private containingStart(index: number): number {
        const trail = this.input.charCodeAt(index),
            lead = this.input.charCodeAt(index - 1);
        return trail >= 0xdc00 && trail <= 0xdfff && lead >= 0xd800 && lead <= 0xdbff
            ? index - 1
            : index;
    }
    private unicodeBackreference(
        state: MatchState,
        from: number,
        to: number,
        ignoreCase: boolean,
        backward: boolean,
    ): boolean {
        let position = state.position;
        for (
            let capturedPosition = backward ? to : from;
            backward ? capturedPosition > from : capturedPosition < to;
        ) {
            if (!this.tick() || (backward ? position <= 0 : position >= this.input.length)) {
                return false;
            }
            const capturedStart = backward
                ? this.containingStart(capturedPosition - 1)
                : capturedPosition;
            const currentStart = backward ? this.containingStart(position - 1) : position;
            const captured = this.codePoint(capturedStart),
                current = this.codePoint(currentStart);
            const equal = ignoreCase
                ? simpleCaseFold(captured) === simpleCaseFold(current)
                : captured === current;
            if (!equal) {
                return false;
            }
            capturedPosition = backward
                ? capturedStart
                : capturedPosition + (captured > 0xffff ? 2 : 1);
            position = backward ? currentStart : position + (current > 0xffff ? 2 : 1);
        }
        state.position = position;
        return true;
    }
    private inClass(instruction: Extract<Instruction, { kind: "class" }>, code: number): boolean {
        let found = instruction.folded !== null && instruction.folded.has(code);
        for (const part of instruction.parts) {
            if (found || !this.tick()) {
                break;
            }
            if (part.kind === "range") {
                if (
                    this.program.unicode &&
                    instruction.ignoreCase &&
                    part.to - part.from >= MAX_FOLDED_RANGE_SIZE
                ) {
                    found = foldedRangeContains(part.from, part.to, code);
                } else if (instruction.folded === null) {
                    found = code >= part.from && code <= part.to;
                }
            } else if (part.kind === "property") {
                found = instruction.ignoreCase
                    ? foldedPropertyContains(part.index, code, part.inverted)
                    : propertyContains(part.index, code) !== part.inverted;
            } else {
                let member: boolean;
                if (part.name === "digit") {
                    member = code >= 48 && code <= 57;
                } else if (part.name === "word") {
                    member = word(code);
                } else {
                    member = isStringWhitespace(code);
                }
                found = member !== part.inverted;
            }
        }
        return found !== instruction.inverted;
    }
    private backreference(
        instruction: Extract<Instruction, { kind: "backreference" | "named-backreference" }>,
        state: MatchState,
    ): boolean {
        let accepted = true;
        let index = instruction.kind === "backreference" ? instruction.index : -1;
        if (instruction.kind === "named-backreference") {
            for (const candidate of instruction.indices) {
                if (!this.tick()) {
                    accepted = false;
                    break;
                }
                if (state.captures[candidate * 2] < 0 || state.captures[candidate * 2 + 1] < 0) {
                    continue;
                }
                if (index !== -1) {
                    throw new Error("multiple participating named captures");
                }
                index = candidate;
            }
        }
        const from = index === -1 ? -1 : state.captures[index * 2],
            to = index === -1 ? -1 : state.captures[index * 2 + 1];
        if (from >= 0 && to >= 0) {
            if (this.program.unicode) {
                accepted = this.unicodeBackreference(
                    state,
                    from,
                    to,
                    instruction.ignoreCase,
                    instruction.backward,
                );
            } else {
                const length = to - from;
                const start = instruction.backward ? state.position - length : state.position;
                accepted = start >= 0 && start + length <= this.input.length;
                for (let i = 0; accepted && i < length; i++) {
                    if (!this.tick()) {
                        accepted = false;
                        break;
                    }
                    const captured = this.input.charCodeAt(from + i),
                        current = this.input.charCodeAt(start + i);
                    accepted = instruction.ignoreCase
                        ? canonicalize(captured, false) === canonicalize(current, false)
                        : captured === current;
                }
                if (accepted) {
                    state.position += instruction.backward ? -length : length;
                }
            }
        }
        return accepted;
    }
    private classSet(program: CompiledClassSet, state: MatchState, stack: Checkpoint[]): boolean {
        const ends = matchClassSet(program, this.input, state.position, () => this.tick());
        for (let i = ends.length - 1; i > 0 && this.tick(); i--) {
            stack.push(this.checkpoint(state.pc, ends[i]));
        }
        if (ends.length === 0) {
            return false;
        }
        state.position = ends[0];
        return true;
    }
    private assertion(
        instruction: Extract<Instruction, { kind: "assertion" }>,
        state: MatchState,
    ): boolean {
        let before = this.program.unicode
            ? this.codePoint(this.containingStart(state.position - 1))
            : this.input.charCodeAt(state.position - 1);
        let after = this.program.unicode
            ? this.codePoint(state.position)
            : this.input.charCodeAt(state.position);
        if (this.program.unicode && instruction.ignoreCase) {
            before = simpleCaseFold(before);
            after = simpleCaseFold(after);
        }
        if (instruction.name === "start") {
            return state.position === 0 || (instruction.multiline && lineTerminator(before));
        } else if (instruction.name === "end") {
            return (
                state.position === this.input.length ||
                (instruction.multiline && lineTerminator(after))
            );
        } else {
            return (word(before) !== word(after)) === (instruction.name === "word");
        }
    }
    private repeat(
        instruction: Extract<Instruction, { kind: "repeat" }>,
        state: MatchState,
        stack: Checkpoint[],
    ): void {
        const count = state.marks[instruction.slot];
        if (instruction.max !== null && count >= instruction.max) {
            state.pc = instruction.exit;
            return;
        }
        this.write(state, false, instruction.slot + 1, state.position);
        if (count < instruction.min) {
            return;
        }
        stack.push(this.checkpoint(instruction.lazy ? state.pc : instruction.exit, state.position));
        if (instruction.lazy) {
            state.pc = instruction.exit;
        }
    }
    match(start: number, sticky: boolean): RegExpMatchResult {
        if (this.program.unicode) {
            start = this.containingStart(start);
        }
        for (
            let attempt = start;
            attempt <= this.input.length && this.failure === null;
            attempt += this.program.unicode && this.codePoint(attempt) > 0xffff ? 2 : 1
        ) {
            if (!this.tick()) {
                break;
            }
            const captures: number[] = [],
                marks: number[] = [];
            for (let i = 0; i < (this.program.captures + 1) * 2; i++) {
                if (!this.tick()) {
                    break;
                }
                captures.push(-1);
            }
            for (let i = 0; i < this.program.marks; i++) {
                if (!this.tick()) {
                    break;
                }
                marks.push(-1);
            }
            this.changes.length = 0;
            const state: MatchState = { pc: 0, position: attempt, captures, marks };
            const stack: Checkpoint[] = [];
            const assertions: AssertionFrame[] = [];
            while (this.tick()) {
                const instruction = this.program.instructions[state.pc++];
                let accepted = true;
                if (instruction.kind === "match") {
                    state.captures[0] = attempt;
                    state.captures[1] = state.position;
                    return {
                        kind: "match",
                        start: attempt,
                        end: state.position,
                        captures: state.captures,
                    };
                } else if (instruction.kind === "lookaround") {
                    assertions.push({
                        resume: this.checkpoint(instruction.end, state.position),
                        backtrackDepth: stack.length,
                        negative: instruction.negative,
                    });
                } else if (instruction.kind === "lookaround-end") {
                    const assertion = assertions.pop();
                    if (assertion === undefined) {
                        throw new Error("lookaround frame invariant");
                    }
                    // A successful assertion commits its first match; later failure cannot re-enter it.
                    stack.length = assertion.backtrackDepth;
                    if (assertion.negative) {
                        this.restore(state, assertion.resume);
                        accepted = false;
                    } else {
                        // Positive assertions retain capture changes. Their private
                        // repeat registers cannot be referenced outside the assertion.
                        state.pc = assertion.resume.pc;
                        state.position = assertion.resume.position;
                    }
                } else if (instruction.kind === "jump") {
                    state.pc = instruction.target;
                } else if (instruction.kind === "split") {
                    stack.push(this.checkpoint(instruction.second, state.position));
                    state.pc = instruction.first;
                } else if (instruction.kind === "save") {
                    this.write(state, true, instruction.slot, state.position);
                } else if (instruction.kind === "clear") {
                    for (let i = instruction.from; i <= instruction.to; i++) {
                        if (!this.tick()) {
                            break;
                        }
                        this.write(state, true, i, -1);
                    }
                } else if (instruction.kind === "count-reset") {
                    this.write(state, false, instruction.slot, 0);
                } else if (instruction.kind === "repeat") {
                    this.repeat(instruction, state, stack);
                } else if (instruction.kind === "repeat-end") {
                    accepted =
                        state.marks[instruction.slot] < instruction.min ||
                        state.marks[instruction.slot + 1] !== state.position;
                    this.write(state, false, instruction.slot, state.marks[instruction.slot] + 1);
                    state.pc = instruction.target;
                } else if (instruction.kind === "mark") {
                    this.write(state, false, instruction.slot, state.position);
                } else if (instruction.kind === "progress") {
                    accepted = state.marks[instruction.slot] !== state.position;
                } else if (instruction.kind === "class-set") {
                    accepted = this.classSet(instruction.program, state, stack);
                } else if (instruction.kind === "assertion") {
                    accepted = this.assertion(instruction, state);
                } else if (
                    instruction.kind === "backreference" ||
                    instruction.kind === "named-backreference"
                ) {
                    accepted = this.backreference(instruction, state);
                } else if (
                    instruction.backward ? state.position <= 0 : state.position >= this.input.length
                ) {
                    accepted = false;
                } else {
                    let position: number;
                    if (instruction.backward) {
                        if (this.program.unicode) {
                            position = this.containingStart(state.position - 1);
                        } else {
                            position = state.position - 1;
                        }
                    } else {
                        position = state.position;
                    }
                    const code = this.program.unicode
                        ? this.codePoint(position)
                        : this.input.charCodeAt(position);
                    if (instruction.kind === "dot") {
                        accepted = instruction.dotAll || !lineTerminator(code);
                    } else {
                        const canonical = instruction.ignoreCase
                            ? canonicalize(code, this.program.unicode)
                            : code;
                        accepted =
                            instruction.kind === "character"
                                ? canonical === instruction.value
                                : this.inClass(instruction, canonical);
                    }
                    if (accepted) {
                        state.position = instruction.backward
                            ? position
                            : state.position + (this.program.unicode && code > 0xffff ? 2 : 1);
                    }
                }
                while (!accepted && this.tick()) {
                    const assertion =
                        assertions.length === 0 ? undefined : assertions[assertions.length - 1];
                    if (assertion !== undefined && stack.length === assertion.backtrackDepth) {
                        assertions.pop();
                        this.restore(state, assertion.resume);
                        accepted = assertion.negative;
                        continue;
                    }
                    const previous = stack.pop();
                    if (previous === undefined) {
                        break;
                    }
                    this.restore(state, previous);
                    accepted = true;
                }
                if (!accepted) {
                    break;
                }
            }
            if (sticky) {
                break;
            }
        }
        return this.failure === null
            ? { kind: "no-match" }
            : { kind: "abrupt", completion: this.failure };
    }
}

// start is a UTF-16 index supplied by the future RegExpBuiltinExec/lastIndex layer.
export function matchRegExp(
    program: RegExpProgram,
    input: string,
    start: number,
    sticky: boolean,
    context: OperationContext,
    loc: Location,
): RegExpMatchResult {
    return new PatternMatcher(program, input, context, loc).match(start, sticky);
}
