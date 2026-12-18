import {
    addDisposableResource,
    ResourceDisposal,
    type DisposableResource,
    type ResourceDisposalStep,
    type DisposalKind,
} from "../src/disposable-resource.js";
import { Realm } from "../src/realm.js";
import { GuestPromise } from "../src/promise.js";
import { prepareBoundedScript } from "../src/script-record.js";
import { createScriptSession, evaluateScript, drainScriptJobs } from "../src/script-execution.js";
import { guestThrow } from "../src/script-completion.js";
import { wellKnownDispose, wellKnownAsyncDispose } from "../src/symbols.js";
import {
    GuestObject,
    UNDEFINED,
    normal,
    sameValue,
    resourceFailure,
    unsupportedFailure,
    type Builtin,
    type Value,
    type ValueCompletion,
    type OperationContext,
    type PropertyKey,
    type ThrowCompletion,
} from "../src/runtime.js";

function check(ok: boolean, label: string): void {
    if (!ok) {
        throw new Error(label);
    }
}
const loc = { line: 3, column: 7 };
const realm = new Realm((_line: string) => {}, "script");
const trace: string[] = [];
let stopTick: ThrowCompletion | null = null;
const context: OperationContext = {
    realm,
    tick: (_loc) => (stopTick === null ? normal() : stopTick),
    call: (callee, receiver, args, site) => {
        if (callee.kind !== "object" || callee.object.callable?.kind !== "builtin") {
            throw new Error("expected test builtin");
        }
        const result = callee.object.callable.invoke(receiver, args, context, site);
        if (result.type !== "normal" && result.type !== "throw") {
            throw new Error("invalid test builtin completion");
        }
        return result.type === "throw" ? result : normal(result.value);
    },
};
function object(value: GuestObject): Value {
    return { kind: "object", object: value };
}
function builtin(invoke: Builtin): Value {
    return object(
        new GuestObject(null, false, { kind: "builtin", realm, initialName: null, invoke }),
    );
}
function data(target: GuestObject, key: PropertyKey, value: Value): void {
    target.bootstrapDefine(key, { value, writable: true, enumerable: false, configurable: true });
}
function getter(target: GuestObject, key: PropertyKey, invoke: Builtin): void {
    target.bootstrapDefine(key, {
        get: builtin(invoke),
        set: UNDEFINED,
        enumerable: false,
        configurable: true,
    });
}
function events(expected: string): void {
    check(trace.join(",") === expected, "events: " + trace.join(","));
    trace.length = 0;
}
function done(step: ResourceDisposalStep, failure: ThrowCompletion | null = null): void {
    check(step.kind === "done" && step.failure === failure, "disposal completed");
}
function awaited(step: ResourceDisposalStep, value: Value = UNDEFINED): void {
    check(step.kind === "await" && sameValue(step.value, value), "disposal await");
}
function resource(
    label: string,
    kind: DisposalKind = "sync",
    result: ValueCompletion = normal(),
): DisposableResource {
    const receiver = object(new GuestObject(null));
    return {
        receiver,
        kind,
        method: builtin((actual, args, _active, _site) => {
            check(sameValue(actual, receiver) && args.length === 0, "disposer receiver/arity");
            trace.push(label);
            return result;
        }),
    };
}
function empty(): DisposableResource {
    return { receiver: UNDEFINED, method: UNDEFINED, kind: "async" };
}
const errorA = guestThrow({ kind: "string", value: "A" }, loc);
const errorB = guestThrow({ kind: "string", value: "B" }, loc);
const stopped = resourceFailure("steps", 2, 1, "test stop", loc);

// Acquisition captures one method and never invokes it until disposal.
{
    const resources: DisposableResource[] = [],
        target = new GuestObject(null),
        method = resource("dispose").method;
    getter(target, wellKnownDispose, (receiver, args, _active, _site) => {
        check(receiver.kind === "object" && receiver.object === target, "getter receiver");
        check(args.length === 0, "getter arity");
        trace.push("get");
        return normal(method);
    });
    check(addDisposableResource(resources, object(target), context, loc).type === "normal", "add");
    events("get");
    data(target, wellKnownDispose, UNDEFINED);
    check(resources.length === 1 && sameValue(resources[0].method, method), "method captured");
    check(
        resources[0].receiver.kind === "object" && resources[0].receiver.object === target,
        "value captured",
    );
    check(
        addDisposableResource(resources, { kind: "null" }, context, loc).type === "normal",
        "sync null",
    );
    check(
        addDisposableResource(resources, UNDEFINED, context, loc).type === "normal",
        "sync undefined",
    );
    check(resources.length === 1, "sync nullish not recorded");
    addDisposableResource(resources, { kind: "null" }, context, loc, "async");
    check(
        resources.length === 2 && resources[1].method.kind === "undefined",
        "async null recorded",
    );
}
{
    const resources: DisposableResource[] = [],
        target = new GuestObject(null),
        method = resource("async", "async").method;
    data(target, wellKnownAsyncDispose, method);
    // ScriptC needs a completion return type for a throwing-only builtin callback.
    getter(target, wellKnownDispose, (_receiver, _args, _active, _site): ValueCompletion => {
        throw new Error("sync fallback must not be read");
    });
    check(
        addDisposableResource(resources, object(target), context, loc, "async").type === "normal",
        "async preferred",
    );
    check(sameValue(resources[0].method, method), "async method retained");
    data(target, wellKnownAsyncDispose, { kind: "number", value: 1 });
    const invalid = addDisposableResource(resources, object(target), context, loc, "async");
    check(
        invalid.type === "throw" && invalid.diagnostic.name === "TypeError",
        "invalid async method never falls back",
    );
    getter(target, wellKnownAsyncDispose, (_receiver, _args, _active, _site) => errorA);
    check(
        addDisposableResource(resources, object(target), context, loc, "async") === errorA,
        "getter throw identity",
    );
    check(resources.length === 1, "failed acquisition not recorded");
}
for (const kind of ["sync", "async"] as DisposalKind[]) {
    for (const value of [{ kind: "number", value: 1 }, object(new GuestObject(null))] as Value[]) {
        const resources: DisposableResource[] = [];
        const result = addDisposableResource(resources, value, context, loc, kind);
        check(result.type === "throw" && result.diagnostic.name === "TypeError", "not disposable");
        check(resources.length === 0, "invalid acquisition unchanged");
    }
}
{
    const resources: DisposableResource[] = [],
        target = new GuestObject(null);
    data(target, wellKnownDispose, resource("unused").method);
    stopTick = stopped;
    check(
        addDisposableResource(resources, object(target), context, loc) === stopped,
        "allocation stop",
    );
    check(resources.length === 0, "allocation failure unchanged");
    stopTick = null;
}

// Sync disposal preserves completion identity and suppresses in reverse order.
done(new ResourceDisposal([], errorA).advance(context, loc), errorA);
done(new ResourceDisposal([resource("first"), resource("second")], null).advance(context, loc));
events("second,first");
{
    const result = new ResourceDisposal(
        [resource("A", "sync", errorA), resource("B", "sync", errorB)],
        guestThrow({ kind: "number", value: 7 }, loc),
    ).advance(context, loc);
    check(result.kind === "done" && result.failure !== null, "suppressed failure");
    if (result.kind === "done" && result.failure !== null) {
        const outer = result.failure.value;
        check(outer.kind === "object", "outer SuppressedError");
        if (outer.kind === "object") {
            check(
                outer.object.getPrototypeOf() === realm.getErrorPrototype("SuppressedError"),
                "intrinsic prototype",
            );
            const error = outer.object.internalGet("error", outer, context, loc);
            const suppressed = outer.object.internalGet("suppressed", outer, context, loc);
            check(error.type === "normal" && sameValue(error.value, errorA.value), "outer error");
            check(
                suppressed.type === "normal" && suppressed.value.kind === "object",
                "nested suppression",
            );
            if (suppressed.type === "normal" && suppressed.value.kind === "object") {
                const inner = suppressed.value;
                const error = inner.object.internalGet("error", inner, context, loc);
                const original = inner.object.internalGet("suppressed", inner, context, loc);
                check(
                    error.type === "normal" && sameValue(error.value, errorB.value),
                    "inner error",
                );
                check(
                    original.type === "normal" &&
                        original.value.kind === "number" &&
                        original.value.value === 7,
                    "original throw",
                );
            }
        }
    }
    events("B,A");
}

// Nullish async resources still cause an await, including before a sync disposer.
for (const resources of [
    [empty(), empty()],
    [resource("sync"), empty(), empty()],
]) {
    const disposal = new ResourceDisposal(resources, null);
    awaited(disposal.advance(context, loc));
    events("");
    disposal.resume(normal(), context, loc);
    done(disposal.advance(context, loc));
    events(resources.length === 3 ? "sync" : "");
}
{
    const disposal = new ResourceDisposal([empty(), resource("sync")], null);
    awaited(disposal.advance(context, loc));
    events("sync");
    disposal.resume(normal(), context, loc);
    done(disposal.advance(context, loc));
}
for (const nullFirst of [false, true]) {
    const active = resource("async", "async", normal({ kind: "number", value: 9 }));
    const resources = nullFirst ? [empty(), active] : [active, empty()];
    const disposal = new ResourceDisposal(resources, null);
    awaited(disposal.advance(context, loc), { kind: "number", value: 9 });
    events("async");
    disposal.resume(normal(), context, loc);
    done(disposal.advance(context, loc));
}
{
    const disposal = new ResourceDisposal(
        [resource("sync"), resource("throw", "async", errorA), empty()],
        null,
    );
    awaited(disposal.advance(context, loc));
    events("throw");
    disposal.resume(normal(), context, loc);
    done(disposal.advance(context, loc), errorA);
    events("sync");
}
{
    const disposal = new ResourceDisposal([resource("sync"), resource("async", "async")], null);
    awaited(disposal.advance(context, loc));
    disposal.resume(errorA, context, loc);
    done(disposal.advance(context, loc), errorA);
    events("async,sync");
}
for (const fatal of [
    stopped,
    unsupportedFailure("runtime.weak-symbol-key", "TypeError", "test stop", loc),
]) {
    done(new ResourceDisposal([resource("never")], fatal).advance(context, loc), fatal);
    events("");
    done(
        new ResourceDisposal([resource("never"), resource("stop", "sync", fatal)], errorA).advance(
            context,
            loc,
        ),
        fatal,
    );
    events("stop");
    const disposal = new ResourceDisposal([resource("never"), empty()], null);
    awaited(disposal.advance(context, loc));
    disposal.resume(fatal, context, loc);
    done(disposal.advance(context, loc), fatal);
    events("");
}

// Async fallback ignores returned thenables but rejects synchronous guest throws.
function fallback(result: ValueCompletion, expected: Value, rejected: boolean): void {
    const owner = new Realm((_line: string) => {}, "script");
    const target = new GuestObject(null);
    data(target, wellKnownAsyncDispose, { kind: "null" });
    data(
        target,
        wellKnownDispose,
        builtin((receiver, args, _active, _site) => {
            check(
                receiver.kind === "object" && receiver.object === target && args.length === 0,
                "fallback receiver",
            );
            return result;
        }),
    );
    const probe = owner.createBuiltin("probe", 0, (_receiver, _args, active, site) => {
        const resources: DisposableResource[] = [];
        check(
            addDisposableResource(resources, object(target), active, site, "async").type ===
                "normal",
            "fallback acquisition",
        );
        const disposal = new ResourceDisposal(resources, null);
        const step = disposal.advance(active, site);
        check(
            step.kind === "await" &&
                step.value.kind === "object" &&
                step.value.object instanceof GuestPromise,
            "fallback promise",
        );
        return step.kind === "await" ? normal(step.value) : normal();
    });
    owner.defineScriptGlobal("probe", { value: object(probe) });
    owner.defineScriptGlobal("expected", { value: expected });
    owner.defineScriptGlobal("rejected", { value: { kind: "boolean", value: rejected } });
    const prepared = prepareBoundedScript(
        {
            id: "fallback",
            text: "var observed=false;probe().then(function(v){observed=!rejected&&v===expected},function(e){observed=rejected&&e===expected})",
        },
        owner,
    );
    check(prepared.kind === "ready", "fallback prepares");
    const session = createScriptSession();
    if (prepared.kind === "ready") {
        check(
            evaluateScript(session, prepared.record).completion.type === "normal",
            "fallback executes",
        );
        check(drainScriptJobs(session).failures.length === 0, "fallback jobs");
    }
    const after = prepareBoundedScript({ id: "fallback-result", text: "observed" }, owner);
    check(after.kind === "ready", "fallback result prepares");
    if (after.kind === "ready") {
        const observation = evaluateScript(session, after.record).completion;
        check(
            observation.type === "normal" &&
                observation.value.kind === "boolean" &&
                observation.value.value,
            "fallback settlement",
        );
    }
}
const thenable = new GuestObject(null);
getter(thenable, "then", (_receiver, _args, _active, _site): ValueCompletion => {
    throw new Error("sync disposer return must not be assimilated");
});
fallback(normal(object(thenable)), UNDEFINED, false);
fallback(errorA, errorA.value, true);
console.log("Disposable resources passed");
