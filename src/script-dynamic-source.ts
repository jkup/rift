import type { Realm } from "./realm.js";
import type { ScriptPreparation } from "./script-record.js";
import {
    languageFailure,
    resourceFailure,
    unsupportedFailure,
    type ThrowCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

// Parsing happens before entering the dynamic code. In particular, a ShadowRealm
// syntax error belongs to the caller, even though the record belongs to the child.
export function dynamicSourceFailure(
    prepared: Exclude<ScriptPreparation, { kind: "ready" }>,
    realm: Realm,
    capability: "runtime.eval-source" | "runtime.dynamic-function-source",
    loc: Location,
): ThrowCompletion {
    if (prepared.kind === "profile-rejected") {
        throw new Error("invalid dynamic source Realm");
    }
    const message = prepared.diagnostic.message;
    if (prepared.kind === "conflict" || prepared.rejection.kind === "syntax-error") {
        return languageFailure(realm, "SyntaxError", message, loc);
    }
    const rejection = prepared.rejection;
    if (rejection.kind === "resource-limit") {
        return resourceFailure(rejection.guardCode, rejection.count, rejection.limit, message, loc);
    }
    return unsupportedFailure(capability, "SyntaxError", message, loc);
}
