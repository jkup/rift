import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { verifiedIcu4x } from "./icu4x-artifacts.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const { addon } = await verifiedIcu4x(root);
const require = createRequire(import.meta.url);
const backend = require(addon);
// These host-only declarations are direct FFI calls in the native build. The
// Node preloader supplies the same ABI through an addon linked to the same data.
Object.defineProperties(globalThis, {
    riftIcuLocale: { value: backend.locale },
    riftIcuCalendar: { value: backend.calendar },
    riftIcuCalendarFields: { value: backend.calendarFields },
});
