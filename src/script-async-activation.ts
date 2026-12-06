import { isExecutionKey, type ExecutionKey } from "./script-execution-internal.js";
import type { ExecutionContinuation } from "./script-continuation.js";
import type { ScriptFrameSnapshot } from "./script-execution-types.js";
import type { Realm } from "./realm.js";
import type { PromiseCapability } from "./promise.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import type { Stmt } from "./syntax.js";

export class AsyncActivation {
    #continuation: ExecutionContinuation | null;
    #state: "suspended" | "executing" | "completed" = "suspended";
    constructor(
        key: ExecutionKey,
        readonly realm: Realm,
        readonly capability: PromiseCapability,
        frame: ScriptFrameSnapshot,
        body: Stmt[],
        readonly module: ModuleLinkRecord | null = null,
    ) {
        if (!isExecutionKey(key)) {
            throw new Error("invalid async activation");
        }
        this.#continuation = bodyContinuation(frame, body);
    }
    start(key: ExecutionKey): ExecutionContinuation {
        if (!isExecutionKey(key) || this.#state !== "suspended" || this.#continuation === null) {
            throw new Error("invalid async resume");
        }
        const continuation = this.#continuation;
        this.#continuation = null;
        this.#state = "executing";
        return continuation;
    }
    suspend(key: ExecutionKey, continuation: ExecutionContinuation): void {
        if (!isExecutionKey(key) || this.#state !== "executing") {
            throw new Error("invalid async suspension");
        }
        this.#continuation = continuation;
        this.#state = "suspended";
    }
    complete(key: ExecutionKey): void {
        if (!isExecutionKey(key)) {
            throw new Error("invalid async completion");
        }
        this.#continuation = null;
        this.#state = "completed";
    }
}

export function bodyContinuation(frame: ScriptFrameSnapshot, body: Stmt[]): ExecutionContinuation {
    return {
        expressionFrames: [],
        sequences: [
            {
                kind: "sequence",
                frame,
                body,
                resourceScope: true,
                nextStatement: 0,
                depth: 0,
            },
        ],
        yieldLoc: null,
        receiver: null,
        delegate: null,
    };
}
