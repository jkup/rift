import { GuestObject, type Value } from "./runtime.js";
import { WeakKeyedCollection } from "./weak-keyed-collection.js";

export class GuestWeakMap extends GuestObject {
    readonly data = new WeakKeyedCollection<Value>();
}
