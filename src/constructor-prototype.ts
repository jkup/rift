import type { Realm } from "./realm.js";
import { getFunctionRealm } from "./object-brand.js";
import type { GuestObject, OperationContext, ErrorName } from "./runtime.js";
import type { ObjectCompletion } from "./object-conversion.js";
import type { Location } from "./syntax.js";
import type { ElementKind } from "./binary-elements.js";

export type ConstructorPrototype =
    | { readonly typedArray: ElementKind }
    | "ArrayBuffer"
    | "SharedArrayBuffer"
    | "DataView"
    | "Iterator"
    | "DisposableStack"
    | "AsyncDisposableStack"
    | "Temporal.ZonedDateTime"
    | "Date"
    | "Intl.Locale"
    | "Temporal.PlainMonthDay"
    | "Temporal.PlainYearMonth"
    | "Temporal.PlainDateTime"
    | "Temporal.PlainDate"
    | "Temporal.Duration"
    | "Temporal.PlainTime"
    | "Temporal.Instant"
    | "Generator"
    | "GeneratorFunction"
    | "AsyncFunction"
    | "AsyncGenerator"
    | "AsyncGeneratorFunction"
    | "RegExp"
    | "ShadowRealm"
    | "Promise"
    | "Object"
    | "Function"
    | "Array"
    | "Boolean"
    | "Number"
    | "String"
    | "WeakSet"
    | "WeakMap"
    | "Map"
    | "Set"
    | ErrorName;

export function getPrototypeFromConstructor(
    constructor: GuestObject,
    intrinsic: ConstructorPrototype,
    context: OperationContext,
    loc: Location,
): ObjectCompletion {
    const callable = constructor.callable;
    if (callable === null) {
        throw new Error("callable required");
    }
    if (callable.realm.profile !== context.realm.profile) {
        throw new Error("cross-profile constructor");
    }
    const prototype = constructor.internalGet(
        "prototype",
        { kind: "object", object: constructor },
        context,
        loc,
    );
    if (prototype.type === "throw") {
        return prototype;
    }
    if (prototype.value.kind === "object") {
        return { type: "normal", value: prototype.value.object };
    }
    const functionRealm = getFunctionRealm(constructor, context, loc);
    if (functionRealm.type === "throw") {
        return functionRealm;
    }
    return intrinsicPrototype(functionRealm.value, intrinsic);
}
function intrinsicPrototype(realm: Realm, intrinsic: ConstructorPrototype): ObjectCompletion {
    if (typeof intrinsic !== "string") {
        const proto = realm.binary.typedArrayPrototypes.get(intrinsic.typedArray);
        if (proto === undefined) {
            throw new Error("missing typed array intrinsic prototype");
        }
        return { type: "normal", value: proto };
    }
    switch (intrinsic) {
        case "Intl.Locale":
            return { type: "normal", value: realm.intl.localePrototype };
        case "ArrayBuffer":
            return { type: "normal", value: realm.binary.arrayBufferPrototype };
        case "SharedArrayBuffer":
            return { type: "normal", value: realm.binary.sharedArrayBufferPrototype };
        case "DataView":
            return { type: "normal", value: realm.binary.dataViewPrototype };
        case "DisposableStack":
            return { type: "normal", value: realm.disposableStackPrototype };
        case "AsyncDisposableStack":
            return { type: "normal", value: realm.asyncDisposableStackPrototype };
        case "Iterator":
            return { type: "normal", value: realm.iteratorPrototype };
        case "Temporal.ZonedDateTime":
            return { type: "normal", value: realm.temporalZonedDateTimePrototype };
        case "Date":
            return { type: "normal", value: realm.datePrototype };
        case "Temporal.PlainDateTime":
            return { type: "normal", value: realm.temporalPlainDateTimePrototype };
        case "Temporal.PlainMonthDay":
            return { type: "normal", value: realm.temporalPlainMonthDayPrototype };
        case "Temporal.PlainYearMonth":
            return { type: "normal", value: realm.temporalPlainYearMonthPrototype };
        case "Temporal.PlainDate":
            return { type: "normal", value: realm.temporalPlainDatePrototype };
        case "Temporal.Duration":
            return { type: "normal", value: realm.temporalDurationPrototype };
        case "Temporal.PlainTime":
            return { type: "normal", value: realm.temporalPlainTimePrototype };
        case "Temporal.Instant":
            return { type: "normal", value: realm.temporalInstantPrototype };
        case "Generator":
            return { type: "normal", value: realm.generatorPrototype };
        case "GeneratorFunction":
            return { type: "normal", value: realm.generatorFunctionPrototype };
        case "AsyncGenerator":
            return { type: "normal", value: realm.asyncGeneratorPrototype };
        case "AsyncGeneratorFunction":
            return { type: "normal", value: realm.asyncGeneratorFunctionPrototype };
        case "AsyncFunction":
            return { type: "normal", value: realm.asyncFunctionPrototype };
        case "RegExp":
            return { type: "normal", value: realm.regexpPrototype };
        case "ShadowRealm":
            return { type: "normal", value: realm.shadowRealmPrototype };
        case "Promise":
            return { type: "normal", value: realm.promisePrototype };
        case "Object":
            return { type: "normal", value: realm.objectPrototype };
        case "Function":
            return { type: "normal", value: realm.functionPrototype };
        case "Array":
            return { type: "normal", value: realm.arrayPrototype };
        case "Boolean":
            return { type: "normal", value: realm.booleanPrototype };
        case "Number":
            return { type: "normal", value: realm.numberPrototype };
        case "String":
            return { type: "normal", value: realm.stringPrototype };
        case "WeakSet":
            return { type: "normal", value: realm.weakSetPrototype };
        case "WeakMap":
            return { type: "normal", value: realm.weakMapPrototype };
        case "Map":
            return { type: "normal", value: realm.mapPrototype };
        case "Set":
            return { type: "normal", value: realm.setPrototype };
        default:
            return { type: "normal", value: realm.getErrorPrototype(intrinsic) };
    }
}
