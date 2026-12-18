import {
    GuestObject,
    languageFailure,
    type Value,
    type OperationContext,
    type ThrowCompletion,
} from "../runtime.js";
import type { Location } from "../syntax.js";

export class GuestLocale extends GuestObject {
    constructor(
        readonly locale: string,
        readonly keywords: Map<string, string>,
        proto: GuestObject,
    ) {
        super(proto);
    }
}

export function localeObject(
    receiver: Value,
    context: OperationContext,
    loc: Location,
): { type: "normal"; value: GuestLocale } | ThrowCompletion {
    if (receiver.kind !== "object" || !(receiver.object instanceof GuestLocale)) {
        return languageFailure(context.realm, "TypeError", "receiver is not an Intl.Locale", loc);
    }
    return { type: "normal", value: receiver.object };
}
