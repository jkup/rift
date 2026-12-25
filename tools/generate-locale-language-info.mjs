import assert from "node:assert/strict";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "oxfmt";
import { sha256 } from "./native-release-support.mjs";

// Pass the CLDR common directory from an unmodified checkout of the pinned
// revision. Hash file contents instead of the packaging of the GitHub archive.
const root = fileURLToPath(new URL("../", import.meta.url));
const cldr = JSON.parse(readFileSync(resolve(root, "tools/locale-alias-inputs.json"), "utf8"));
const directory = resolve(
    process.argv.slice(2).find((arg) => arg !== "--check") ??
        `build/locale-data/cldr-${cldr.revision}/common`,
);

function xml(bytes) {
    return bytes.toString("utf8").replace(/<!--[\s\S]*?-->/g, "");
}

function verifiedInput(file, hash) {
    const bytes = readFileSync(resolve(directory, file));
    assert.equal(sha256(bytes), hash, file);
    return xml(bytes);
}

function localeFiles(folder, hash, parse) {
    const dir = resolve(directory, folder);
    const manifest = [];
    const entries = new Map();
    for (const name of readdirSync(dir).sort()) {
        if (name.endsWith(".xml")) {
            const bytes = readFileSync(resolve(dir, name));
            manifest.push(name + " " + sha256(bytes));
            entries.set(name.slice(0, -4), parse(xml(bytes)));
        }
    }
    assert.equal(sha256(manifest.join("\n")), hash, folder);
    return entries;
}

const supplemental = verifiedInput(
    "supplemental/supplementalData.xml",
    "745150ec1408d50e1a272b65654a5dd645f3e60f5cc2898b576f725b28538d1a",
);
const bcp47 = verifiedInput(
    "bcp47/collation.xml",
    cldr.files.find((file) => file.path === "collation.xml").sha256,
);
const collationNames = new Map();
const co = bcp47.match(/<key name="co"[^>]*>([\s\S]*?)<\/key>/)[1];
for (const [, name, attributes] of co.matchAll(/<type name="(\w+)"([^>]*)\/>/g)) {
    const alias = attributes.match(/alias="(\w+)"/);
    collationNames.set(alias ? alias[1] : name, name);
}

// Use the component's own parent exceptions before ordinary tag truncation.
function parentLocales(component) {
    const block = supplemental
        .split("<parentLocales" + component + ">")[1]
        .split("</parentLocales>")[0];
    const parents = new Map();
    for (const [, parent, locales] of block.matchAll(
        /<parentLocale parent="(\w+)"[^>]* locales="([^"]+)"/g,
    )) {
        for (const locale of locales.split(/\s+/)) {
            parents.set(locale, parent);
        }
    }
    return parents;
}

function defaultNumberingSystem(text) {
    const tag = text.match(
        /<defaultNumberingSystem(?: draft="\w+")?>([^<]+)<\/defaultNumberingSystem>/,
    );
    if (!tag || tag[1] === "↑↑↑") {
        return [];
    }
    assert(/^[a-z0-9]{3,8}$/.test(tag[1]), tag[1]);
    return [tag[1]];
}

function sortCollations(text) {
    const types = [];
    for (const [, attributes] of text.matchAll(/<collation\s+([^>]+)>/g)) {
        const type = attributes.match(/type=["']([^"']+)["']/)[1];
        if (
            /\balt=|draft=["']unconfirmed/.test(attributes) ||
            type.startsWith("private-") ||
            type === "standard" ||
            type === "search"
        ) {
            continue;
        }
        const name = collationNames.get(type);
        assert(name, type);
        types.push(name);
    }
    return types;
}

function truncate(locale) {
    const end = locale.lastIndexOf("_");
    return end === -1 ? "root" : locale.slice(0, end);
}

// Numbering systems inherit one default. Collation types inherit individually.
// Store only changes from ordinary prefix lookup, including any CLDR exception
// where truncation would incorrectly retain a more specific language's data.
function preferences(entries, parents, merge) {
    function resolveLocale(locale) {
        const local = entries.get(locale) ?? [];
        if (locale === "root") {
            return local;
        }
        const inherited = resolveLocale(parents.get(locale) ?? truncate(locale));
        return merge(local, inherited);
    }
    const locales = new Set([...entries.keys(), ...parents.keys()]);
    const table = [];
    for (const locale of [...locales].sort()) {
        const values = resolveLocale(locale);
        if (locale !== "root" && values.join() === resolveLocale(truncate(locale)).join()) {
            continue;
        }
        const key = locale === "root" ? "und" : locale.replaceAll("_", "-");
        // Guest prefix lookup can ignore variants as long as none occur here.
        assert(/^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2}|-\d{3})?$/.test(key), key);
        table.push([key, values]);
    }
    return table;
}

const numbers = localeFiles(
    "main",
    "cd43f1cf8c863c948102f33c61e7e7a8cdd0b9302067af358f3229b15c1fff42",
    defaultNumberingSystem,
);
const collations = localeFiles(
    "collation",
    "c1df8b593435b76d78e822394faed885018fc0ef579f347b2266132e1e8f0c15",
    sortCollations,
);
assert.deepEqual(numbers.get("root"), ["latn"]);
assert.deepEqual(collations.get("root").sort(), ["emoji", "eor"]);
const numberingSystems = preferences(numbers, parentLocales(""), (local, inherited) =>
    local.length ? local : inherited,
);
const sortOrders = preferences(
    collations,
    parentLocales(' component="collations"'),
    (local, inherited) => [...new Set([...local, ...inherited])].sort(),
);

const file = resolve(root, "src/intl/locale-language-data.ts");
const result = await format(
    file,
    `// Generated from CLDR ${cldr.version} by tools/generate-locale-language-info.mjs.
// Sources: common/main and common/collation at ${cldr.revision}.
// License: docs/data/cldr-license.txt.
export const localeNumberingSystems = new Map<string, string[]>(${JSON.stringify(numberingSystems)});
export const localeCollations = new Map<string, string[]>(${JSON.stringify(sortOrders)});
`,
    { tabWidth: 4, printWidth: 100 },
);
assert.deepEqual(result.errors, []);
if (process.argv.includes("--check")) {
    assert.equal(sha256(readFileSync(file)), sha256(result.code), file);
} else {
    writeFileSync(file, result.code);
}
console.log(
    `CLDR language data: ${numberingSystems.length} numbering and ${sortOrders.length} collation entries`,
);
