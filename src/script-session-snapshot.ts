import { FunctionActivation } from "./script-function-activation.js";
import { scriptThisEnvironment } from "./script-environment.js";
import { UNDEFINED, type Value } from "./runtime.js";
import type {
    ScriptFrameSnapshot,
    ScriptSourceSnapshot,
    ScriptSessionSnapshot,
} from "./script-execution-types.js";

export function scriptSessionSnapshot(
    frame: ScriptFrameSnapshot | null,
    abrupt: ScriptSourceSnapshot | null,
    steps: number,
    calls: number,
    depth: number,
): ScriptSessionSnapshot {
    const thisEnvironment = frame === null ? null : scriptThisEnvironment(frame.lexical);
    let thisValue: Value;
    if (
        thisEnvironment instanceof FunctionActivation &&
        thisEnvironment.callable.isDerivedClassConstructor
    ) {
        thisValue = thisEnvironment.inspectThis();
    } else if (frame === null) {
        thisValue = UNDEFINED;
    } else {
        thisValue = frame.thisValue;
    }
    return {
        steps,
        calls,
        depth,
        active:
            frame === null
                ? null
                : {
                      realm: frame.realm,
                      record: frame.record,
                      scopeId: frame.scopeId,
                      lexical: frame.lexical,
                      variable: frame.variable,
                      strict: frame.strict,
                      thisValue,
                      function: frame.function,
                      privateEnvironment: frame.privateEnvironment,
                      phase: frame.phase,
                  },
        lastAbrupt: copyScriptSource(abrupt),
    };
}

export function copyScriptSource(source: ScriptSourceSnapshot | null): ScriptSourceSnapshot | null {
    return source === null
        ? null
        : {
              realm: source.realm,
              record: source.record,
              unitId: source.unitId,
              loc: { line: source.loc.line, column: source.loc.column },
          };
}
