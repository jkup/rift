import type { Realm } from "../realm.js";
import type { ExecutableScript } from "../script-record.js";
import type { ScriptSourceSnapshot, ScriptSession } from "../script-execution.js";
import type { ScriptSite } from "./script-observation-types.js";

export function verifyObservedHistory(
    session: ScriptSession,
    source: ScriptSourceSnapshot | null,
): void {
    if (source === null) {
        return;
    }
    const history = session.inspect().lastAbrupt;
    if (
        history === null ||
        history.record !== source.record ||
        history.realm !== source.realm ||
        history.unitId !== source.unitId ||
        history.loc.line !== source.loc.line ||
        history.loc.column !== source.loc.column
    ) {
        throw new Error("original history retained");
    }
}

export function registeredRealmId(realm: Realm, realms: Map<Realm, string>): string {
    const id = realms.get(realm);
    if (id === undefined) {
        throw new Error("unregistered entry Realm");
    }
    return id;
}

export function scriptSourceSite(
    snapshot: ScriptSourceSnapshot,
    records: Map<ExecutableScript, string>,
    realms: Map<Realm, string>,
): ScriptSite {
    const unitId = records.get(snapshot.record);
    const realmId = realms.get(snapshot.realm);
    if (unitId === undefined || unitId !== snapshot.unitId || realmId === undefined) {
        throw new Error("unregistered Script source");
    }
    return { unitId, realmId, location: { line: snapshot.loc.line, column: snapshot.loc.column } };
}

export function verifyScriptCleanup(session: ScriptSession, previousSteps: number): number {
    const state = session.inspect();
    if (
        state.active !== null ||
        state.calls !== 0 ||
        state.depth !== 0 ||
        state.steps < previousSteps
    ) {
        throw new Error("Script cleanup/budget");
    }
    return state.steps;
}
