import { SyntheticModuleRecord } from "./synthetic-module.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import {
    isExecutionKey,
    scriptRecordRealm,
    validHostScriptContext,
    type ExecutionKey,
    ExecutionEngine,
    type ExecutableScript,
} from "./script-execution-internal.js";
import type {
    ScriptLimits,
    ScriptEvaluation,
    ObservedScriptEvaluation,
    ScriptJobDrain,
    ScriptSessionSnapshot,
} from "./script-execution-types.js";
import type { OperationContext } from "./runtime.js";

export class ScriptSession {
    #engine: ExecutionEngine | null = null;
    #key: ExecutionKey;
    #limits: ScriptLimits;
    constructor(key: ExecutionKey, limits: ScriptLimits) {
        if (!isExecutionKey(key)) {
            throw new Error("invalid Script session constructor");
        }
        this.#key = key;
        this.#limits = { maxSteps: limits.maxSteps, maxCalls: limits.maxCalls };
    }
    static #engineFor(session: ScriptSession, record: ExecutableScript): ExecutionEngine {
        if (!(session instanceof ScriptSession) || !(#engine in session)) {
            throw new Error("invalid Script session");
        }
        const realm = scriptRecordRealm(record, session.#key);
        if (session.#engine === null) {
            session.#engine = new ExecutionEngine(
                realm,
                session.#limits.maxSteps,
                session.#limits.maxCalls,
                session.#key,
            );
        }
        return session.#engine;
    }
    static evaluate(
        session: ScriptSession,
        record: ExecutableScript,
        module = false,
    ): ScriptEvaluation {
        const engine = ScriptSession.#engineFor(session, record);
        return engine.runScript(
            record,
            session.#key,
            false,
            false,
            module ? { kind: "module-body", module: null } : { kind: "script" },
        ).evaluation;
    }
    static evaluateModuleGraph(session: ScriptSession, module: ModuleLinkRecord): ScriptEvaluation {
        const record = module.record;
        if (record instanceof SyntheticModuleRecord) {
            throw new Error("session entry requires a source module");
        }
        const engine = ScriptSession.#engineFor(session, record);
        return engine.runScript(record, session.#key, false, false, {
            kind: "module-graph",
            module,
        }).evaluation;
    }
    static evaluateModuleObserved(
        session: ScriptSession,
        module: ModuleLinkRecord,
        settled: boolean,
    ): ObservedScriptEvaluation | null {
        const record = module.record;
        if (record instanceof SyntheticModuleRecord) {
            throw new Error("session entry requires a source module");
        }
        const engine = ScriptSession.#engineFor(session, record);
        if (settled) {
            const root = module.evaluation.cycleRoot ?? module;
            if (root.evaluation.status !== "evaluated") {
                return null;
            }
        }
        return engine.runScript(record, session.#key, true, false, {
            kind: settled ? "module-result" : "module-graph",
            module,
        });
    }
    static evaluateObserved(
        session: ScriptSession,
        record: ExecutableScript,
    ): ObservedScriptEvaluation {
        const engine = ScriptSession.#engineFor(session, record);
        return engine.runScript(record, session.#key, true);
    }
    static drainJobs(session: ScriptSession): ScriptJobDrain {
        if (!(session instanceof ScriptSession) || !(#engine in session)) {
            throw new Error("invalid Script session");
        }
        return session.#engine === null
            ? { completed: 0, failures: [], fatal: false }
            : session.#engine.drainJobs(session.#key);
    }
    static evaluateHost(
        session: ScriptSession,
        record: ExecutableScript,
        context: OperationContext,
    ): ScriptEvaluation {
        if (
            !(session instanceof ScriptSession) ||
            !(#engine in session) ||
            session.#engine === null ||
            session.#engine.context !== context ||
            !validHostScriptContext(context)
        ) {
            throw new Error("host Script requires the active builtin session");
        }
        return session.#engine.runScript(record, session.#key, false, true).evaluation;
    }
    inspect(): ScriptSessionSnapshot {
        if (!(#engine in this)) {
            throw new Error("invalid Script session");
        }
        return this.#engine === null
            ? { steps: 0, calls: 0, depth: 0, active: null, lastAbrupt: null }
            : this.#engine.inspectScript(this.#key);
    }
}
