import type { Realm } from "../realm.js";
import { registerArrayBuffer } from "./array-buffer.js";
import { registerDataView } from "./data-view.js";

export function registerBinary(realm: Realm): void {
    realm.binary.arrayBufferConstructor = registerArrayBuffer(realm);
    registerDataView(realm);
}
