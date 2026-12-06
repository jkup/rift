import type { RegExpClassSet } from "./regexp-class-set-types.js";
import type { RegExpClassPart } from "./regexp-pattern-types.js";
import type { OperationContext, ThrowCompletion } from "../runtime.js";
import type { Location } from "../syntax.js";
import { stringPropertyText } from "../unicode/unicode-string-properties.js";
import { simpleCaseFold } from "../unicode/unicode-case-fold.js";
import {
    foldedPropertyContains,
    foldedRangeContains,
    propertyContains,
} from "../unicode/unicode-properties.js";
import { isStringWhitespace } from "../strings.js";

type CompiledSet =
    | { kind: "class"; parts: RegExpClassPart[]; inverted: boolean }
    | { kind: "strings"; values: Set<string> }
    | { kind: "union" | "intersection" | "subtraction"; operands: CompiledSet[] }
    | { kind: "complement"; operand: CompiledSet };
type StringTrieNode = { edges: Map<number, number>; terminal: boolean };
export type CompiledClassSet = {
    tree: CompiledSet;
    strings: StringTrieNode[];
    ignoreCase: boolean;
    backward: boolean;
};
export type ClassSetCompileResult =
    | { kind: "ready"; program: CompiledClassSet }
    | { kind: "abrupt"; completion: ThrowCompletion };

function classPartContains(part: RegExpClassPart, point: number, ignoreCase: boolean): boolean {
    if (part.kind === "range") {
        return ignoreCase
            ? foldedRangeContains(part.from, part.to, point)
            : point >= part.from && point <= part.to;
    }
    if (part.kind === "property") {
        // v-mode folds the positive property before taking its complement.
        const member = ignoreCase
            ? foldedPropertyContains(part.index, point, false)
            : propertyContains(part.index, point);
        return member !== part.inverted;
    }
    let member: boolean;
    if (part.name === "digit") {
        member = point >= 48 && point <= 57;
    } else if (part.name === "word") {
        member =
            (point >= 48 && point <= 57) ||
            (point >= 65 && point <= 90) ||
            (point >= 97 && point <= 122) ||
            point === 95;
    } else {
        member = isStringWhitespace(point);
    }
    return member !== part.inverted;
}

function contains(
    set: CompiledSet,
    value: string,
    point: number,
    ignoreCase: boolean,
    tick: () => boolean,
): boolean {
    if (!tick()) {
        return false;
    }
    if (set.kind === "strings") {
        return set.values.has(value);
    }
    if (set.kind === "class") {
        if (point < 0) {
            return false;
        }
        for (const part of set.parts) {
            if (!tick()) {
                return false;
            }
            if (classPartContains(part, point, ignoreCase)) {
                return !set.inverted;
            }
        }
        return set.inverted;
    }
    if (set.kind === "complement") {
        return point >= 0 && !contains(set.operand, value, point, ignoreCase, tick);
    }
    for (let i = 0; i < set.operands.length; i++) {
        const member = contains(set.operands[i], value, point, ignoreCase, tick);
        if (set.kind === "union" && member) {
            return true;
        }
        if (set.kind === "intersection" && !member) {
            return false;
        }
        if (set.kind === "subtraction" && (i === 0 ? !member : member)) {
            return false;
        }
    }
    return set.kind !== "union";
}

class ClassSetCompiler {
    private failure: ThrowCompletion | null = null;
    private candidates = new Set<string>();
    constructor(
        private readonly context: OperationContext,
        private readonly loc: Location,
        private readonly ignoreCase: boolean,
        private readonly backward: boolean,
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
    private normalize(text: string): string {
        let result = "";
        for (let i = 0; i < text.length && this.tick();) {
            const point = text.codePointAt(i) ?? 0;
            result += String.fromCodePoint(this.ignoreCase ? simpleCaseFold(point) : point);
            i += point > 0xffff ? 2 : 1;
        }
        return result;
    }
    private stringSet(values: string[]): CompiledSet | null {
        const normalized = new Set<string>();
        for (const value of values) {
            if (!this.tick()) {
                return null;
            }
            const text = this.normalize(value);
            normalized.add(text);
            const point = text.codePointAt(0) ?? 0;
            if (text.length !== (point > 0xffff ? 2 : 1)) {
                this.candidates.add(text);
            }
        }
        return { kind: "strings", values: normalized };
    }
    private resolve(set: RegExpClassSet): CompiledSet | null {
        if (!this.tick()) {
            return null;
        }
        if (set.kind === "class") {
            return set;
        }
        if (set.kind === "strings") {
            return this.stringSet(set.values);
        }
        if (set.kind === "string-property") {
            return this.stringSet(stringPropertyText(set.index).split("|"));
        }
        if (set.kind === "complement") {
            const operand = this.resolve(set.operand);
            return operand === null ? null : { kind: "complement", operand };
        }
        const operands: CompiledSet[] = [];
        for (const operand of set.operands) {
            const resolved = this.resolve(operand);
            if (resolved === null) {
                return null;
            }
            operands.push(resolved);
        }
        return { kind: set.kind, operands };
    }
    private insert(nodes: StringTrieNode[], value: string): void {
        const points: number[] = [];
        for (let i = 0; i < value.length && this.tick();) {
            const point = value.codePointAt(i) ?? 0;
            points.push(point);
            i += point > 0xffff ? 2 : 1;
        }
        let current = 0;
        for (let i = 0; i < points.length && this.tick(); i++) {
            const point = points[this.backward ? points.length - 1 - i : i];
            const node = nodes[current];
            let next = node.edges.get(point);
            if (next === undefined) {
                next = nodes.length;
                node.edges.set(point, next);
                nodes.push({ edges: new Map(), terminal: false });
            }
            current = next;
        }
        nodes[current].terminal = true;
    }
    compile(set: RegExpClassSet): ClassSetCompileResult {
        const tree = this.resolve(set);
        const strings: StringTrieNode[] = [{ edges: new Map(), terminal: false }];
        if (tree !== null) {
            for (const value of this.candidates) {
                if (!this.tick()) {
                    break;
                }
                if (contains(tree, value, -1, this.ignoreCase, () => this.tick())) {
                    this.insert(strings, value);
                }
            }
        }
        if (this.failure !== null) {
            return { kind: "abrupt", completion: this.failure };
        }
        if (tree === null) {
            throw new Error("Unicode set compilation invariant");
        }
        return {
            kind: "ready",
            program: { tree, strings, ignoreCase: this.ignoreCase, backward: this.backward },
        };
    }
}

export function compileClassSet(
    set: RegExpClassSet,
    ignoreCase: boolean,
    backward: boolean,
    context: OperationContext,
    loc: Location,
): ClassSetCompileResult {
    return new ClassSetCompiler(context, loc, ignoreCase, backward).compile(set);
}

function previousPointStart(input: string, end: number): number {
    const trail = input.charCodeAt(end - 1),
        lead = input.charCodeAt(end - 2);
    return trail >= 0xdc00 && trail <= 0xdfff && lead >= 0xd800 && lead <= 0xdbff
        ? end - 2
        : end - 1;
}

export function matchClassSet(
    program: CompiledClassSet,
    input: string,
    start: number,
    tick: () => boolean,
): number[] {
    const ends: number[] = [];
    if (program.strings[0].terminal) {
        ends.push(start);
    }
    let node = 0,
        position = start,
        first = true;
    while ((program.backward ? position > 0 : position < input.length) && tick()) {
        const at = program.backward ? previousPointStart(input, position) : position;
        const raw = input.codePointAt(at) ?? 0;
        const point = program.ignoreCase ? simpleCaseFold(raw) : raw;
        position = program.backward ? at : at + (raw > 0xffff ? 2 : 1);
        if (
            first &&
            contains(program.tree, String.fromCodePoint(point), point, program.ignoreCase, tick)
        ) {
            ends.push(position);
        }
        first = false;
        const next = program.strings[node].edges.get(point);
        if (next === undefined) {
            break;
        }
        node = next;
        if (program.strings[node].terminal) {
            ends.push(position);
        }
    }
    // CompileClassSetExpression tries longer strings first, then single points
    // and the empty string. Backtracking retains all shorter alternatives.
    return ends.reverse();
}
