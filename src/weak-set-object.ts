import { GuestObject } from "./runtime.js";
import { WeakKeyedCollection } from "./weak-keyed-collection.js";

export class GuestWeakSet extends GuestObject {
    readonly data = new WeakKeyedCollection<boolean>();
}
