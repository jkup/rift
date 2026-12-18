import { applyBinaryOperator, skipsRightOperand } from "./binary-operator.js";
import {
    getReferenceValue,
    putReferenceValue,
    type EvaluationReference,
} from "./evaluation-reference.js";
import type { Completion, OperationContext, Value } from "./runtime.js";
import type { AssignExpr, CompoundExpr, Location } from "./syntax.js";

// Keep the reference that was read, including any converted property key.
// Guest code can change the key or receiver before the write, even without suspension.
export type PendingAssignment =
    | {
          kind: "assignment-value";
          expression: AssignExpr | CompoundExpr;
          reference: EvaluationReference;
      }
    | {
          kind: "compound-value";
          expression: CompoundExpr;
          reference: EvaluationReference;
          left: Value;
      };

export function prepareAssignment(
    expression: AssignExpr | CompoundExpr,
    reference: EvaluationReference,
    readLoc: Location,
    context: OperationContext,
): Completion | { type: "pending"; assignment: PendingAssignment } {
    if (expression.kind === "compound") {
        const left = getReferenceValue(context, reference, readLoc);
        if (left.type !== "normal" || skipsRightOperand(expression.op, left.value)) {
            return left;
        }
        if (expression.op !== "&&" && expression.op !== "||" && expression.op !== "??") {
            return {
                type: "pending",
                assignment: { kind: "compound-value", expression, reference, left: left.value },
            };
        }
    }
    // Logical assignment reads once but writes the RHS itself on the taken path.
    return { type: "pending", assignment: { kind: "assignment-value", expression, reference } };
}

export function finishAssignment(
    assignment: PendingAssignment,
    value: Value,
    context: OperationContext,
): Completion {
    if (assignment.kind === "compound-value") {
        const computed = applyBinaryOperator(
            assignment.expression.op,
            assignment.left,
            value,
            context,
            assignment.expression.loc,
        );
        if (computed.type === "throw") {
            return computed;
        }
        value = computed.value;
    }
    return putReferenceValue(context, assignment.reference, value, assignment.expression.loc);
}
