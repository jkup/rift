import type { Realm } from "../realm.js";
import type { ThrowCompletion } from "../runtime.js";
import type { ScriptSourceSnapshot } from "../script-execution.js";
import type { ObservedScriptEvaluation } from "../script-throw-inspection.js";
import type {
    ScriptConstructor,
    ScriptOriginalThrow,
    ScriptResult,
    ScriptSite,
} from "./script-observation-types.js";

function originalThrow(
    completion: ThrowCompletion,
    source: ScriptSourceSnapshot,
    site: (source: ScriptSourceSnapshot) => ScriptSite,
): ScriptOriginalThrow {
    const origin = completion.origin.kind;
    if (origin !== "guest" && origin !== "engine-diagnostic") {
        throw new Error("not an ordinary throw");
    }
    return { valueKind: completion.value.kind, origin, site: site(source) };
}
function fatalResult(completion: ThrowCompletion): ScriptResult {
    const origin = completion.origin;
    if (origin.kind === "resource-limit") {
        return {
            kind: "resource-limit",
            guardCode: origin.guardCode,
            count: origin.count,
            limit: origin.limit,
        };
    }
    if (origin.kind === "unsupported-operation") {
        return {
            kind: "unsupported-operation",
            phase: "runtime",
            capabilityCode: origin.capabilityCode,
        };
    }
    throw new Error("ordinary throw requires constructor projection");
}

export function projectObservedThrow(
    observed: ObservedScriptEvaluation,
    realms: Map<Realm, string>,
    site: (source: ScriptSourceSnapshot) => ScriptSite,
): { source: ScriptSite; result: ScriptResult; original: ScriptOriginalThrow | null } {
    const completion = observed.evaluation.completion;
    if (completion.type !== "throw") {
        throw new Error("throw projection requires an abrupt completion");
    }
    if (observed.source === null) {
        throw new Error("missing original source");
    }
    const source = site(observed.source);
    if (
        completion.origin.kind === "resource-limit" ||
        completion.origin.kind === "unsupported-operation"
    ) {
        return { source, result: fatalResult(completion), original: null };
    }
    const original = originalThrow(completion, observed.source, site);
    const inspection = observed.inspection;
    if (inspection === null) {
        throw new Error("missing throw inspection");
    }
    const kind = inspection.kind;
    if (kind === "resource-limit" || kind === "unsupported-operation") {
        return {
            source: site(inspection.source),
            result: fatalResult(inspection.completion),
            original,
        };
    }
    let constructor: ScriptConstructor;
    if (kind === "available" || kind === "non-string-name") {
        const realmId = realms.get(inspection.realm);
        if (realmId === undefined) {
            constructor = {
                outcome: "unregistered-realm",
                name: null,
                realmId: null,
                secondary: null,
            };
        } else if (kind === "available") {
            constructor = {
                outcome: "available",
                name: inspection.name,
                realmId,
                secondary: null,
            };
        } else {
            constructor = { outcome: "non-string-name", name: null, realmId, secondary: null };
        }
    } else if (kind === "abrupt") {
        constructor = {
            outcome: "abrupt",
            name: null,
            realmId: null,
            secondary: originalThrow(inspection.completion, inspection.source, site),
        };
    } else {
        constructor = { outcome: kind, name: null, realmId: null, secondary: null };
    }
    return {
        source,
        original: null,
        result: {
            kind: "throw",
            phase: "runtime",
            original,
            constructor,
        },
    };
}
