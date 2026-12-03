import { GuestObject } from "./runtime.js";

// Realm-owned identities stay separate from mutable guest global bindings.
export class BinaryIntrinsics {
    readonly arrayBufferPrototype: GuestObject;
    arrayBufferConstructor: GuestObject | null = null;

    constructor(objectPrototype: GuestObject) {
        this.arrayBufferPrototype = new GuestObject(objectPrototype);
    }
}
