import type { Realm } from "../realm.js";
import type { Location } from "../syntax.js";
import {
    GuestObject,
    languageFailure,
    normal,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
} from "../runtime.js";
import { iteratorCloseNormally, iteratorCloseOnThrow, type IteratorRecord } from "../iterator.js";
import { iteratorResult } from "../iterator-result.js";
import { wellKnownToStringTag } from "../symbols.js";

export class IteratorHelper extends GuestObject {
    state: "start" | "yield" | "executing" | "done" = "start";
    constructor(
        proto: GuestObject,
        readonly resume: GuestObject,
        readonly underlying: IteratorRecord[],
    ) {
        super(proto);
    }
}

export function closeIterators(
    iterators: IteratorRecord[],
    completion: ValueCompletion,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    let result = completion;
    for (let i = iterators.length - 1; i >= 0; i--) {
        result =
            result.type === "throw"
                ? iteratorCloseOnThrow(iterators[i], result, context, loc)
                : iteratorCloseNormally(iterators[i], context, loc);
        if (
            result.type === "throw" &&
            (result.origin.kind === "resource-limit" ||
                result.origin.kind === "unsupported-operation")
        ) {
            return result;
        }
    }
    return result;
}

function helperCall(
    receiver: Value,
    returning: boolean,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof IteratorHelper)) {
        return languageFailure(
            context.realm,
            "TypeError",
            "receiver is not an iterator helper",
            loc,
        );
    }
    const helper = receiver.object;
    if (helper.state === "executing") {
        return languageFailure(
            context.realm,
            "TypeError",
            "iterator helper is already running",
            loc,
        );
    }
    if (helper.state === "done") {
        return iteratorResult(UNDEFINED, true, context, loc);
    }
    if (returning && helper.state === "start") {
        // Unlike a suspended yield, returning before the first next completes
        // the helper before looking up or invoking the underlying return method.
        helper.state = "done";
        const closed = closeIterators(helper.underlying, normal(), context, loc);
        return closed.type === "throw" ? closed : iteratorResult(UNDEFINED, true, context, loc);
    }
    helper.state = "executing";
    // The private resume builtin belongs to the creator Realm. Borrowing another
    // Realm's public next/return must not change the closure's result/error Realm.
    const result = context.call(
        { kind: "object", object: helper.resume },
        receiver,
        [{ kind: "boolean", value: returning }],
        loc,
    );
    if (result.type === "throw") {
        helper.state = "done";
    }
    return result;
}

export function createIteratorHelperPrototype(realm: Realm): GuestObject {
    const proto = new GuestObject(realm.iteratorPrototype);
    realm.registerBuiltin(proto, "next", 0, (receiver, _args, context, loc) =>
        helperCall(receiver, false, context, loc),
    );
    realm.registerBuiltin(proto, "return", 0, (receiver, _args, context, loc) =>
        helperCall(receiver, true, context, loc),
    );
    proto.bootstrapDefine(wellKnownToStringTag, {
        value: { kind: "string", value: "Iterator Helper" },
        configurable: true,
    });
    return proto;
}
