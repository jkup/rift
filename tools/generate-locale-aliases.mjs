import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = resolve(
    process.argv.slice(2).find((arg) => arg !== "--check") ?? "build/cldr-bcp47",
);
const manifest = JSON.parse(readFileSync(new URL("./locale-alias-inputs.json", import.meta.url)));
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const aliases = new Map();
const valuePattern = /^[a-z0-9]{3,8}(?:-[a-z0-9]{3,8})*$/;

// This extracts attributes only from the hash-pinned CLDR BCP47 key/type tags.
// XML entities occur in descriptions, never in the identifier attributes we use.
function attributes(text) {
    return Object.fromEntries([...text.matchAll(/([\w]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
}
function addAlias(extension, key, alias, canonical) {
    alias = alias.toLowerCase();
    if (!valuePattern.test(alias) || alias === canonical) {
        return;
    }
    assert(valuePattern.test(canonical), canonical);
    const id = `${extension}-${key}-${alias}`;
    assert(!aliases.has(id) || aliases.get(id) === canonical, id);
    aliases.set(id, canonical);
}
function collect(text) {
    const contents = text.replace(/<!--[\s\S]*?-->/g, "");
    const keys = [...contents.matchAll(/<key\s+([^>]+)>([\s\S]*?)<\/key>/g)];
    assert.equal(keys.length, [...contents.matchAll(/<key\s/g)].length);
    for (const match of keys) {
        const key = attributes(match[1]);
        const extension = key.extension ?? "u";
        assert(extension === "u" || extension === "t");
        assert(/^[a-z0-9]{2}$/.test(key.name));
        const types = [...match[2].matchAll(/<type\s+([^>]+)\/>/g)];
        assert.equal(types.length, [...match[2].matchAll(/<type\s/g)].length);
        for (const typeMatch of types) {
            const type = attributes(typeMatch[1]);
            const canonical = type.preferred ?? type.name;
            const names = [type.name, ...(type.alias ?? "").split(/\s+/)];
            for (const alias of names) {
                addAlias(extension, key.name, alias, canonical);
            }
        }
    }
}

let license, defaultLikelySubtags;
for (const file of manifest.files) {
    const bytes = readFileSync(resolve(directory, file.path));
    assert.equal(bytes.length, file.bytes, file.path);
    assert.equal(hash(bytes), file.sha256, file.path);
    if (file.path === "LICENSE") {
        license = bytes;
    } else if (file.path === "likelySubtags.xml") {
        const match = bytes
            .toString("utf8")
            .match(/<likelySubtag from="und" to="([a-z]+_[A-Z][a-z]+_[A-Z]+)"\s*\/>/);
        assert(match, "missing default likely subtags");
        defaultLikelySubtags = match[1].replaceAll("_", "-");
    } else {
        collect(bytes.toString("utf8"));
    }
}
assert(license);
assert(defaultLikelySubtags);
for (const [id, target] of aliases) {
    assert(!aliases.has(id.slice(0, 5) + target), `alias chain: ${id}`);
}
const entries = [...aliases].sort(([left], [right]) => (left < right ? -1 : 1));
const source = `// Generated from CLDR ${manifest.version} by tools/generate-locale-aliases.mjs.
// Hashes: docs/data/locale-alias-provenance.json. License: docs/data/cldr-license.txt.
// Supplements ICU4X issue #746; only well-formed Unicode/t extension values occur here.
export const defaultLikelySubtags = ${JSON.stringify(defaultLikelySubtags)};

const aliases = new Map<string, string>([
${entries.map(([key, value]) => `    [${JSON.stringify(key)}, ${JSON.stringify(value)}],`).join("\n")}
]);

export function canonicalExtensionValue(extension: string, key: string, value: string): string {
    const replacement = aliases.get(extension + "-" + key + "-" + value);
    const canonical = replacement === undefined ? value : replacement;
    return extension === "u" && canonical === "true" ? "" : canonical;
}
`;
const provenance = { ...manifest, aliases: entries.length, outputSha256: hash(source) };
mkdirSync(resolve(root, "src/intl"), { recursive: true });
for (const [path, content] of [
    ["src/intl/locale-aliases.ts", source],
    ["docs/data/locale-alias-provenance.json", JSON.stringify(provenance, null, 2) + "\n"],
    ["docs/data/cldr-license.txt", license],
]) {
    const destination = resolve(root, path);
    if (process.argv.includes("--check")) {
        assert.equal(hash(readFileSync(destination)), hash(content), path);
    } else {
        writeFileSync(destination, content);
    }
}
console.log(`CLDR ${manifest.version}: ${entries.length} extension aliases`);
