import type { Realm } from "../realm.js";
import {
    registerFunctionConstructor,
    registerGeneratorFunctionConstructor,
    registerAsyncFunctionConstructor,
    registerAsyncGeneratorFunctionConstructor,
} from "./function-constructor.js";
import { registerReflect } from "./reflect.js";
import { registerProxy } from "./proxy.js";
export function registerReflectionIntrinsics(realm: Realm): void {
    registerFunctionConstructor(realm);
    registerGeneratorFunctionConstructor(realm);
    registerAsyncFunctionConstructor(realm);
    registerAsyncGeneratorFunctionConstructor(realm);
    registerReflect(realm);
    registerProxy(realm);
}
