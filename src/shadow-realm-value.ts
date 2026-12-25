import { copyNameAndLength } from "./builtins/function-bind.js";
import { getFunctionRealm } from "./object-brand.js";
import { fatalPromiseCompletion } from "./promise.js";
import type { Realm } from "./realm.js";
import {
    languageFailure,
    normal,
    type GuestObject,
    type OperationContext,
    type ThrowCompletion,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

// CreateTypeErrorCopy must not inspect a guest exception, even for its message.
// Resource stops and unsupported operations are engine outcomes, not guest errors.
export function shadowFailure(
    error: ThrowCompletion,
    context: OperationContext,
    loc: Location,
): ThrowCompletion {
    return fatalPromiseCompletion(error)
        ? error
        : languageFailure(context.realm, "TypeError", "ShadowRealm operation failed", loc);
}

export function wrapShadowResult(
    result: ValueCompletion,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    return result.type === "throw"
        ? shadowFailure(result, context, loc)
        : wrapValue(result.value, context.realm, context, loc);
}

// https://tc39.es/proposal-shadowrealm/#sec-getwrappedvalue
// Always create a fresh non-constructible function. Its guarded builtin call
// installs the destination Realm before any argument, receiver or target work.
function wrapValue(
    value: Value,
    destination: Realm,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (value.kind !== "object") {
        return normal(value);
    }
    const target = value.object;
    if (target.callable === null) {
        return languageFailure(
            context.realm,
            "TypeError",
            "ShadowRealm requires a primitive or callable",
            loc,
        );
    }
    const budget = context.tick(loc);
    if (budget.type === "throw") {
        return budget;
    }
    const wrapper = destination.createBuiltin("", 0, (receiver, args, callContext, callLoc) =>
        callWrapped(target, receiver, args, callContext, callLoc),
    );
    if (context.inShadowRealm === undefined) {
        throw new Error("ShadowRealm execution unavailable");
    }
    // A getter can itself be a callable Proxy. Its apply trap must receive an
    // argument list allocated with the target Realm's Array.prototype.
    const copied = context.inShadowRealm(target.callable.realm, (_caller) =>
        copyNameAndLength(wrapper, target, "", 0, context, loc),
    );
    return copied.type === "throw" ? shadowFailure(copied, context, loc) : copied;
}

function callWrapped(
    target: GuestObject,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    // GetFunctionRealm checks revoked proxies before any argument metadata reads.
    const realm = getFunctionRealm(target, context, loc);
    if (realm.type === "throw") {
        return realm;
    }
    const wrappedArgs: Value[] = [];
    for (const arg of args) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const wrapped = wrapValue(arg, realm.value, context, loc);
        if (wrapped.type === "throw") {
            return wrapped;
        }
        wrappedArgs.push(wrapped.value);
    }
    const wrappedThis = wrapValue(receiver, realm.value, context, loc);
    if (wrappedThis.type === "throw") {
        return wrappedThis;
    }
    if (context.inShadowRealm === undefined) {
        throw new Error("ShadowRealm execution unavailable");
    }
    const result = context.inShadowRealm(realm.value, (_caller) =>
        context.call({ kind: "object", object: target }, wrappedThis.value, wrappedArgs, loc),
    );
    return wrapShadowResult(result, context, loc);
}
