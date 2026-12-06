import type { Realm } from "../realm.js";
import { normal, UNDEFINED } from "../runtime.js";
import { toString } from "../conversion.js";
import { toPrimitive } from "../primitive-conversion.js";
import {
    drainScriptJobs,
    type ScriptSession,
    type ScriptSourceSnapshot,
    type ScriptJobFailure,
} from "../script-execution.js";
import type { ScriptResult } from "./script-observation-types.js";

type AsyncCheckpoint = { result: ScriptResult; source: ScriptSourceSnapshot | null };

export function drainTestJobs(session: ScriptSession): AsyncCheckpoint | null {
    const drained = drainScriptJobs(session);
    if (drained.failures.length === 0) {
        return null;
    }
    // A fatal stop wins over an earlier ordinary job failure.
    const index = drained.fatal ? drained.failures.length - 1 : 0;
    return jobFailure(drained.failures[index]);
}

function jobFailure(failure: ScriptJobFailure): AsyncCheckpoint {
    const origin = failure.completion.origin;
    if (origin.kind === "resource-limit") {
        return {
            result: {
                kind: "resource-limit",
                guardCode: origin.guardCode,
                count: origin.count,
                limit: origin.limit,
            },
            source: failure.source,
        };
    }
    if (origin.kind === "unsupported-operation") {
        return {
            result: {
                kind: "unsupported-operation",
                phase: "runtime",
                capabilityCode: origin.capabilityCode,
            },
            source: failure.source,
        };
    }
    return {
        result: { kind: "async-failure", reasonCode: "job-throw" },
        source: failure.source,
    };
}

// Test262's unmodified doneprintHandle.js owns $DONE and its error formatting.
// Only its print protocol crosses this per-attempt host boundary. No host event
// loop or guest-source wrapper is needed: Rift queues all guest jobs explicitly.
export class AsyncTestCompletion {
    private completions = 0;
    private failureMessage: string | null = null;

    constructor(realm: Realm) {
        realm.registerBuiltin(realm.globalObject, "print", 1, (_receiver, args, context, loc) => {
            const primitive = toPrimitive(
                args.length === 0 ? UNDEFINED : args[0],
                "string",
                context,
                loc,
            );
            if (primitive.type === "throw") {
                return primitive;
            }
            const message = toString(primitive.value, loc, context.realm);
            if (message.type === "throw") {
                return message;
            }
            const text = message.value;
            if (text === "Test262:AsyncTestComplete") {
                // Saturating at two keeps duplicate detection bounded.
                this.completions = Math.min(2, this.completions + 1);
            } else if (
                text.startsWith("Test262:AsyncTestFailure:") &&
                this.failureMessage === null
            ) {
                // Keep the first diagnostic useful without retaining arbitrarily
                // large guest strings or overflowing the observation protocol.
                this.failureMessage = text.slice(0, 1000);
            }
            return normal();
        });
    }

    finish(session: ScriptSession): AsyncCheckpoint {
        // Never stop on the first completion: later jobs can fail, call $DONE
        // again, or exhaust the same budget used by harness and test evaluation.
        return drainTestJobs(session) ?? this.check();
    }

    check(): AsyncCheckpoint {
        let result: ScriptResult = { kind: "normal" };
        if (this.failureMessage !== null) {
            result = {
                kind: "async-failure",
                reasonCode: "reported-failure",
                diagnostic: this.failureMessage,
            };
        } else if (this.completions === 0) {
            result = { kind: "async-failure", reasonCode: "missing-completion" };
        } else if (this.completions !== 1) {
            result = { kind: "async-failure", reasonCode: "duplicate-completion" };
        }
        return { result, source: null };
    }
}
