import type { Value, OperationContext, ThrowCompletion } from "./runtime.js";
import type { NumberCompletion } from "./conversion.js";
import type { Location } from "./syntax.js";

export type ValueComparator = (
    left: Value,
    right: Value,
    comparator: Value,
    context: OperationContext,
    loc: Location,
) => NumberCompletion;
type ValueListCompletion = { type: "normal"; value: Value[] } | ThrowCompletion;

export function sortValues(
    values: Value[],
    comparator: Value,
    compare: ValueComparator,
    context: OperationContext,
    loc: Location,
): ValueListCompletion {
    let source = values;
    let target: Value[] = [];
    for (let width = 1; width < values.length; width *= 2) {
        for (let start = 0; start < values.length; start += width * 2) {
            const middle = Math.min(start + width, values.length);
            const end = Math.min(start + width * 2, values.length);
            let left = start,
                right = middle;
            for (let index = start; index < end; index++) {
                const tick = context.tick(loc);
                if (tick.type === "throw") {
                    return tick;
                }
                if (left === middle) {
                    target[index] = source[right++];
                    continue;
                }
                if (right === end) {
                    target[index] = source[left++];
                    continue;
                }
                const compared = compare(source[left], source[right], comparator, context, loc);
                if (compared.type === "throw") {
                    return compared;
                }
                // Taking the left element on ties preserves original order.
                target[index] = compared.value <= 0 ? source[left++] : source[right++];
            }
        }
        const previous = source;
        source = target;
        target = previous;
    }
    return { type: "normal", value: source };
}
