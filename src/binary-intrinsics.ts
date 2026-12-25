import { GuestObject } from "./runtime.js";
import { elementKinds, type ElementKind } from "./binary-elements.js";

// Realm-owned identities stay separate from mutable guest global bindings.
export class BinaryIntrinsics {
    readonly arrayBufferPrototype: GuestObject;
    readonly sharedArrayBufferPrototype: GuestObject;
    readonly dataViewPrototype: GuestObject;
    readonly typedArrayPrototype: GuestObject;
    readonly typedArrayPrototypes = new Map<ElementKind, GuestObject>();
    readonly typedArrayConstructors = new Map<ElementKind, GuestObject>();
    arrayBufferConstructor: GuestObject | null = null;
    sharedArrayBufferConstructor: GuestObject | null = null;

    constructor(objectPrototype: GuestObject) {
        this.arrayBufferPrototype = new GuestObject(objectPrototype);
        this.sharedArrayBufferPrototype = new GuestObject(objectPrototype);
        this.dataViewPrototype = new GuestObject(objectPrototype);
        this.typedArrayPrototype = new GuestObject(objectPrototype);
        for (const kind of elementKinds) {
            this.typedArrayPrototypes.set(kind, new GuestObject(this.typedArrayPrototype));
        }
    }
}
