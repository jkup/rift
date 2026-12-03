import type { Realm } from "../realm.js";
import { registerArrayBuffer } from "./array-buffer.js";
import { registerDataView } from "./data-view.js";
import { registerTypedArrays } from "./typed-array.js";

export function registerBinary(realm: Realm): void {
    realm.binary.arrayBufferConstructor = registerArrayBuffer(realm);
    registerDataView(realm);
    registerTypedArrays(realm);
}
