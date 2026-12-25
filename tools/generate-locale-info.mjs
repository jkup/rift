import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "oxfmt";
import { sha256 } from "./native-release-support.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = resolve(
    process.argv.slice(2).find((arg) => arg !== "--check") ?? "build/locale-data",
);
const cldr = JSON.parse(readFileSync(resolve(root, "tools/locale-alias-inputs.json"), "utf8"));
const iana = JSON.parse(
    readFileSync(resolve(root, "docs/data/iana-timezone-identifiers-provenance.json"), "utf8"),
);

function verifiedInput(name, hash, url) {
    const path = resolve(directory, name);
    const bytes = readFileSync(path);
    assert.equal(sha256(bytes), hash, "expected " + name + " from " + url);
    return bytes.toString("utf8");
}

const supplemental = verifiedInput(
    "supplementalData.xml",
    "745150ec1408d50e1a272b65654a5dd645f3e60f5cc2898b576f725b28538d1a",
    `https://raw.githubusercontent.com/unicode-org/cldr/${cldr.revision}/common/supplemental/supplementalData.xml`,
).replace(/<!--[\s\S]*?-->/g, "");
const zoneTab = verifiedInput(
    "zone.tab",
    iana.sourceHashes["zone.tab"],
    `https://raw.githubusercontent.com/eggert/tz/${iana.release}/zone.tab`,
);

// Only read the simple, whitespace-separated attributes of these hash-pinned
// CLDR elements. No XML entities occur in their identifiers or preferences.
function rows(name) {
    const tags = [...supplemental.matchAll(new RegExp("<" + name + "\\s+([^>]+)/>", "g"))];
    assert(tags.length > 0, name);
    return tags.map(([, attributes]) =>
        Object.fromEntries(
            [...attributes.matchAll(/(\w+)="([^"]*)"/g)].map(([, key, value]) => [key, value]),
        ),
    );
}

function words(text) {
    return text.trim().split(/\s+/);
}

function addPreferences(table, regions, values) {
    for (const key of words(regions)) {
        const locale = key.replace("_", "-");
        assert(/^(?:[a-z]{2,3}-)?(?:[A-Z]{2}|\d{3})$/.test(locale), locale);
        assert(!table.has(locale), locale);
        table.set(locale, [...new Set(values)]);
    }
}

const calendars = new Map();
for (const { territories, ordering } of rows("calendarPreference")) {
    const names = words(ordering).map((name) => (name === "gregorian" ? "gregory" : name));
    addPreferences(calendars, territories, names);
}

// Day-period forms h, hb and hB share an hour cycle. Keep the preferred
// cycle first even when the allowed patterns list it later.
const hours = new Map();
const cycles = new Map([
    ["K", "h11"],
    ["h", "h12"],
    ["H", "h23"],
    ["k", "h24"],
]);
for (const { regions, preferred, allowed } of rows("hours")) {
    const values = [preferred, ...words(allowed)].map((pattern) => {
        const cycle = cycles.get(pattern[0]);
        assert(cycle, pattern);
        return cycle;
    });
    addPreferences(hours, regions, values);
}

// ICU4X falls back to world week data when a territory is missing. The
// presence set lets RegionPreference ignore unavailable rg overrides first.
const weekRegions = new Set();
for (const name of ["minDays", "firstDay", "weekendStart", "weekendEnd"]) {
    for (const { territories, alt } of rows(name)) {
        if (alt === undefined) {
            for (const region of words(territories)) {
                weekRegions.add(region);
            }
        }
    }
}

const zones = new Map();
for (const line of zoneTab.split("\n")) {
    if (!line || line.startsWith("#")) {
        continue;
    }
    const [region, , identifier] = line.split("\t");
    assert(/^[A-Z]{2}$/.test(region) && identifier, line);
    const entries = zones.get(region) ?? [];
    assert(!entries.includes(identifier), identifier);
    entries.push(identifier);
    zones.set(region, entries);
}
for (const entries of zones.values()) {
    entries.sort();
}

function table(name, entries) {
    const sorted = [...entries].sort(([left], [right]) => (left < right ? -1 : 1));
    return `export const ${name} = new Map<string, string[]>(${JSON.stringify(sorted)});\n`;
}

async function generate(file, text) {
    const result = await format(file, text, { tabWidth: 4, printWidth: 100 });
    assert.deepEqual(result.errors, []);
    const path = resolve(root, "src/intl", file);
    if (process.argv.includes("--check")) {
        assert.equal(sha256(readFileSync(path)), sha256(result.code), file);
    } else {
        writeFileSync(path, result.code);
    }
}

await generate(
    "locale-preferences.ts",
    `// Generated from CLDR ${cldr.version} by tools/generate-locale-info.mjs.
// Source: common/supplemental/supplementalData.xml at ${cldr.revision}.
// License: docs/data/cldr-license.txt.
${table("calendarPreferences", calendars)}
${table("hourCyclePreferences", hours)}
export const weekRegions = new Set<string>(${JSON.stringify([...weekRegions].sort())});
`,
);
await generate(
    "locale-time-zones.ts",
    `// Generated from IANA ${iana.release} zone.tab by tools/generate-locale-info.mjs.
// Source hash: docs/data/iana-timezone-identifiers-provenance.json.
// License: docs/data/iana-timezone-license.txt.
${table("regionTimeZones", zones)}`,
);
console.log(
    `Locale data: ${calendars.size} calendar, ${hours.size} hour cycle, ${weekRegions.size} week and ${zones.size} time zone regions`,
);
