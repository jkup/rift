import type { Realm } from "../realm.js";
import { registerArrayBuffer } from "./array-buffer.js";
import { registerAtomics } from "./atomics.js";
import { registerDataView } from "./data-view.js";
import { registerTypedArrays } from "./typed-array.js";

export function registerBinary(realm: Realm): void {
    realm.binary.arrayBufferConstructor = registerArrayBuffer(realm, "ArrayBuffer");
    realm.binary.sharedArrayBufferConstructor = registerArrayBuffer(realm, "SharedArrayBuffer");
    registerDataView(realm);
    registerTypedArrays(realm);
    registerAtomics(realm);
}
