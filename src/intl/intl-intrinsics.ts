import { GuestObject } from "../runtime.js";

// Intrinsic identities belong to the Realm, independently of guest properties.
export class IntlIntrinsics {
    readonly localePrototype: GuestObject;

    constructor(objectPrototype: GuestObject) {
        this.localePrototype = new GuestObject(objectPrototype);
    }
}
