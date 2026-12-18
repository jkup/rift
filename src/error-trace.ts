// The accessor proposal leaves stack formatting implementation-defined. Rift
// records the guest creation site without retaining host frames or reading
// mutable guest name/message properties. Async ancestry is not synthesized.
import type { Location } from "./syntax.js";
export function errorCreationTrace(name: string, loc: Location | null): string {
    return loc === null ? name : name + "\n    at <guest>:" + loc.line + ":" + loc.column;
}
