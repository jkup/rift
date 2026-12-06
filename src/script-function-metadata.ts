import type { ScriptEnvironment } from "./script-environment.js";
import type { SuperContext } from "./syntax.js";
import type { Realm } from "./realm.js";
import type { FunctionSource } from "./syntax.js";
import type { GuestObject } from "./runtime.js";

export function functionIntrinsicPrototype(realm: Realm, source: FunctionSource): GuestObject {
    if (source.async === true) {
        return source.generator === true
            ? realm.asyncGeneratorFunctionPrototype
            : realm.asyncFunctionPrototype;
    }
    return source.generator === true ? realm.generatorFunctionPrototype : realm.functionPrototype;
}

export function functionInstancePrototype(realm: Realm, source: FunctionSource): GuestObject {
    if (source.generator !== true) {
        return realm.objectPrototype;
    }
    return source.async === true ? realm.asyncGeneratorPrototype : realm.generatorPrototype;
}

export function functionThisMode(
    lexical: boolean,
    strict: boolean,
): "lexical" | "strict" | "global" {
    if (lexical) {
        return "lexical";
    }
    return strict ? "strict" : "global";
}

export function evalSuperContext(environment: ScriptEnvironment | null): SuperContext {
    if (environment?.kind === "class-initializer") {
        return "method";
    }
    if (environment?.kind !== "function") {
        return "none";
    }
    if (environment.callable.isDerivedClassConstructor) {
        return "derived";
    }
    return environment.callable.homeObject === null ? "none" : "method";
}
