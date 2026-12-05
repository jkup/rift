import { addDisposableResource, addDisposalCallback } from "../disposable-resource.js";
import { getPrototypeFromConstructor } from "../constructor-prototype.js";
import {
    GuestAsyncDisposableStack,
    disposeAsyncStack,
    moveAsyncStack,
} from "../async-disposable-stack.js";
import type { Realm } from "../realm.js";
import {
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import { wellKnownAsyncDispose, wellKnownToStringTag } from "../symbols.js";
import type { Location } from "../syntax.js";

type StackMethod = "use" | "adopt" | "defer" | "move" | "disposeAsync" | "get disposed";

// https://tc39.es/ecma262/#sec-asyncdisposablestack-objects
function invokeStackMethod(
    name: StackMethod,
    receiver: Value,
    args: Value[],
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (name === "disposeAsync") {
        return disposeAsyncStack(receiver, context, loc);
    }
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestAsyncDisposableStack)) {
        return languageFailure(
            context.realm,
            "TypeError",
            "receiver is not an AsyncDisposableStack",
            loc,
        );
    }
    const stack = receiver.object;
    if (name === "get disposed") {
        return normal({ kind: "boolean", value: stack.disposed });
    }
    if (stack.disposed) {
        return languageFailure(context.realm, "ReferenceError", "stack is already disposed", loc);
    }
    const value = args.length === 0 ? UNDEFINED : args[0];
    switch (name) {
        case "use":
            return addDisposableResource(stack.resources, value, context, loc, "async");
        case "adopt":
            return addDisposalCallback(
                stack.resources,
                value,
                args.length < 2 ? UNDEFINED : args[1],
                true,
                context,
                loc,
                "async",
            );
        case "defer":
            return addDisposalCallback(
                stack.resources,
                UNDEFINED,
                value,
                false,
                context,
                loc,
                "async",
            );
        case "move":
            return moveAsyncStack(stack, context, loc);
    }
}

function registerStackMethods(realm: Realm): void {
    const methods: { name: StackMethod; length: number }[] = [
        { name: "use", length: 1 },
        { name: "adopt", length: 2 },
        { name: "defer", length: 1 },
        { name: "move", length: 0 },
        { name: "disposeAsync", length: 0 },
    ];
    for (const { name, length } of methods) {
        const method = realm.registerBuiltin(
            realm.asyncDisposableStackPrototype,
            name,
            length,
            (receiver, args, context, loc) => invokeStackMethod(name, receiver, args, context, loc),
        );
        if (name === "disposeAsync") {
            realm.asyncDisposableStackPrototype.bootstrapDefine(wellKnownAsyncDispose, {
                value: method,
                writable: true,
                enumerable: false,
                configurable: true,
            });
        }
    }
    const getter = realm.createBuiltin("get disposed", 0, (receiver, args, context, loc) =>
        invokeStackMethod("get disposed", receiver, args, context, loc),
    );
    realm.asyncDisposableStackPrototype.bootstrapDefine("disposed", {
        get: { kind: "object", object: getter },
        set: UNDEFINED,
        enumerable: false,
        configurable: true,
    });
}

export function registerAsyncDisposableStack(realm: Realm): void {
    const constructor = realm.createBuiltinConstructor(
        "AsyncDisposableStack",
        0,
        (_receiver, _args, context, loc) =>
            languageFailure(context.realm, "TypeError", "AsyncDisposableStack requires new", loc),
        (_callee, newTarget, _args, context, loc) => {
            const prototype = getPrototypeFromConstructor(
                newTarget,
                "AsyncDisposableStack",
                context,
                loc,
            );
            if (prototype.type === "throw") {
                return prototype;
            }
            const allocation = context.tick(loc);
            if (allocation.type === "throw") {
                return allocation;
            }
            return normal({
                kind: "object",
                object: new GuestAsyncDisposableStack(prototype.value),
            });
        },
    );
    constructor.bootstrapDefine("prototype", {
        value: { kind: "object", object: realm.asyncDisposableStackPrototype },
        writable: false,
        enumerable: false,
        configurable: false,
    });
    realm.asyncDisposableStackPrototype.bootstrapDefine("constructor", {
        value: { kind: "object", object: constructor },
        writable: true,
        enumerable: false,
        configurable: true,
    });
    realm.asyncDisposableStackPrototype.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "AsyncDisposableStack" },
        writable: false,
        enumerable: false,
        configurable: true,
    });
    registerStackMethods(realm);
    realm.defineScriptGlobal("AsyncDisposableStack", {
        value: { kind: "object", object: constructor },
        writable: true,
        enumerable: false,
        configurable: true,
    });
}
