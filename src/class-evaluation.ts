import { PrivateEnvironment, PrivateName } from "./private-names.js";
import { declarePrivateName, privateFieldAdd } from "./private-elements.js";
import {
    languageFailure,
    UNDEFINED,
    type GuestObject,
    type OperationContext,
    type PrivateElement,
    type PropertyKey,
    type ThrowCompletion,
    type Value,
} from "./runtime.js";
import type { ScriptFrameSnapshot } from "./script-execution-types.js";
import type { PrivateMethodRecord } from "./script-internal-types.js";
import type { ClassElement, ClassExpr, Location } from "./syntax.js";

// Absent heritage inherits Object.prototype. An explicit extends null gives
// the class prototype a null parent. Read the parent before binding private names.
export function prepareClass(
    expr: ClassExpr,
    superclass: Value | null,
    active: ScriptFrameSnapshot,
    context: OperationContext,
):
    | {
          type: "normal";
          prototypeParent: GuestObject | null;
          constructorParent: GuestObject;
          privateEnvironment: PrivateEnvironment;
      }
    | ThrowCompletion {
    let prototypeParent: GuestObject | null = active.realm.objectPrototype;
    let constructorParent = active.realm.functionPrototype;
    if (superclass !== null) {
        if (superclass.kind === "null") {
            prototypeParent = null;
        } else {
            const loc = expr.heritage === null ? expr.loc : expr.heritage.loc;
            if (superclass.kind !== "object" || superclass.object.constructorSlot === null) {
                return languageFailure(
                    active.realm,
                    "TypeError",
                    "class heritage is not a constructor",
                    loc,
                );
            }
            const parent = superclass.object.internalGet("prototype", superclass, context, loc);
            if (parent.type === "throw") {
                return parent;
            }
            if (parent.value.kind !== "object" && parent.value.kind !== "null") {
                return languageFailure(
                    active.realm,
                    "TypeError",
                    "superclass prototype is not an object or null",
                    loc,
                );
            }
            prototypeParent = parent.value.kind === "object" ? parent.value.object : null;
            constructorParent = superclass.object;
        }
    }
    const privateEnvironment = new PrivateEnvironment(active.privateEnvironment);
    for (const element of expr.elements) {
        if (element.kind === "static-block" || element.key.kind !== "private-name") {
            continue;
        }
        if (privateEnvironment.ownName(element.key.name) !== undefined) {
            continue;
        }
        const declared = declarePrivateName(
            privateEnvironment,
            element.key.name,
            context,
            element.key.loc,
        );
        if (declared.type === "throw") {
            return declared;
        }
    }

    return { type: "normal", prototypeParent, constructorParent, privateEnvironment };
}

export function classElementName(key: PropertyKey | PrivateName): string {
    if (key instanceof PrivateName) {
        return key.description;
    }
    if (typeof key === "string") {
        return key;
    }
    return key.description === undefined ? "" : "[" + key.description + "]";
}

export function recordPrivateMethod(
    methods: Map<PrivateName, PrivateMethodRecord>,
    key: PrivateName,
    element: Extract<ClassElement, { kind: "method" | "get" | "set" }>,
    value: Value,
): void {
    const previous = methods.get(key);
    if (previous !== undefined) {
        if (previous.element.kind !== "accessor" || element.kind === "method") {
            throw new Error("invalid private accessor pair");
        }
        if (element.kind === "get") {
            previous.element.get = value;
        } else {
            previous.element.set = value;
        }
    } else {
        const entry: PrivateElement =
            element.kind === "method"
                ? { kind: "method", value }
                : {
                      kind: "accessor",
                      get: element.kind === "get" ? value : UNDEFINED,
                      set: element.kind === "set" ? value : UNDEFINED,
                  };
        methods.set(key, { element: entry, loc: element.key.loc });
    }
}

export function defineClassField(
    receiver: GuestObject,
    key: PropertyKey | PrivateName,
    value: Value,
    context: OperationContext,
    loc: Location,
): ThrowCompletion | null {
    if (key instanceof PrivateName) {
        const added = privateFieldAdd(receiver, key, value, context, loc);
        return added.type === "throw" ? added : null;
    }
    const defined = receiver.defineOwnProperty(
        key,
        { value, writable: true, enumerable: true, configurable: true },
        context,
        loc,
    );
    if (defined.type === "throw") {
        return defined;
    }
    return defined.value
        ? null
        : languageFailure(context.realm, "TypeError", "cannot define class field", loc);
}
