import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { sha256 } from "./native-release-support.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = join(root, "build/icu4x", `${process.platform}-${process.arch}`);
const report = JSON.parse(readFileSync(join(directory, "build.json"), "utf8"));
if (report.version !== 1 || report.addon !== join(directory, "rift-icu4x.node")) {
    throw new Error("Invalid ICU4X Node build manifest");
}
const artifact = report.artifacts.find((entry) => entry.path === report.addon);
if (artifact === undefined || sha256(readFileSync(report.addon)) !== artifact.sha256) {
    throw new Error("ICU4X Node addon does not match its build manifest");
}
const require = createRequire(import.meta.url);
const backend = require(report.addon);
// These host-only declarations are direct FFI calls in the native build. The
// Node preloader supplies the same ABI through an addon linked to the same data.
Object.defineProperties(globalThis, {
    riftIcuLocale: { value: backend.locale },
    riftIcuCalendar: { value: backend.calendar },
    riftIcuCalendarFields: { value: backend.calendarFields },
});
