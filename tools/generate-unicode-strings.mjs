import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = resolve(process.argv[2] ?? "build/unicode-string-source");
const manifest = JSON.parse(readFileSync(new URL("./unicode-string-inputs.json", import.meta.url)));
const hash = (text) => createHash("sha256").update(text).digest("hex");
const names = [
    "Basic_Emoji",
    "Emoji_Keycap_Sequence",
    "RGI_Emoji_Flag_Sequence",
    "RGI_Emoji_Modifier_Sequence",
    "RGI_Emoji_Tag_Sequence",
    "RGI_Emoji_ZWJ_Sequence",
];
const properties = new Map(names.map((name) => [name, new Map()]));
assert.equal(manifest.version, "17.0.0");
for (const file of manifest.files) {
    const bytes = readFileSync(resolve(directory, file.path));
    assert.equal(bytes.length, file.bytes, file.path);
    assert.equal(hash(bytes), file.sha256, file.path);
    for (const line of bytes.toString("utf8").split(/\r?\n/)) {
        const content = line.split("#")[0].trim();
        if (content === "") {
            continue;
        }
        const [codes, name] = content.split(";").map((field) => field.trim());
        const property = properties.get(name);
        assert(property, name);
        if (codes.includes("..")) {
            const [start, end] = codes.split("..").map((code) => parseInt(code, 16));
            for (let code = start; code <= end; code++) {
                property.set(String(code), [code]);
            }
        } else {
            const sequence = codes.split(/\s+/).map((code) => parseInt(code, 16));
            assert(sequence.length > 0);
            property.set(sequence.join(","), sequence);
        }
    }
}
function compareSequences(left, right) {
    for (let i = 0; i < Math.min(left.length, right.length); i++) {
        if (left[i] !== right[i]) {
            return left[i] - right[i];
        }
    }
    return left.length - right.length;
}
function quotedUnicode(text) {
    // Escaped UTF-16 keeps generated emoji/tag data inspectable as ASCII.
    return JSON.stringify(text).replace(
        /[^\x20-\x7e]/g,
        (char) => "\\u" + char.charCodeAt(0).toString(16).padStart(4, "0"),
    );
}
const counts = {},
    all = new Set();
const tables = names.map((name) => {
    const sequences = [...properties.get(name).values()].sort(compareSequences);
    counts[name] = sequences.length;
    return sequences
        .map((sequence) => {
            for (const code of sequence) {
                assert(Number.isInteger(code) && code >= 0 && code <= 0x10ffff);
                assert(code !== 0x7c && !(code >= 0xd800 && code <= 0xdfff));
            }
            const text = String.fromCodePoint(...sequence);
            all.add(text);
            return text;
        })
        .join("|");
});
counts.RGI_Emoji = all.size;
assert.equal(
    all.size,
    Object.values(counts)
        .slice(0, -1)
        .reduce((sum, count) => sum + count, 0),
);
const source = `// Generated from Unicode 17.0.0 by tools/generate-unicode-strings.mjs.
// Source hashes and license: docs/data/unicode-strings-provenance.json and unicode-license.txt.
// Each immutable table contains nonempty strings separated by ASCII |, which
// cannot occur in an emoji sequence. RGI_Emoji is their disjoint union.
const propertyNames = [
${[...names, "RGI_Emoji"].map((name) => "    " + JSON.stringify(name) + ",").join("\n")}
];
const propertyTexts = [
${tables.map((table) => "    " + quotedUnicode(table) + ",").join("\n")}
];

export function stringPropertyIndex(name: string): number {
    return propertyNames.indexOf(name);
}

export function stringPropertyText(index: number): string {
    if (index < 0 || index >= propertyNames.length) {
        throw new Error("invalid Unicode string property index");
    }
    return index === propertyTexts.length ? propertyTexts.join("|") : propertyTexts[index];
}
`;
const provenance = {
    version: manifest.version,
    sources: manifest.files.map(({ path, url, sha256 }) => ({ path, url, sha256 })),
    outputSha256: hash(source),
    counts,
    reference:
        "https://tc39.es/ecma262/multipage/text-processing.html#table-binary-unicode-properties-of-strings",
};
for (const [name, text] of [
    ["src/unicode/unicode-string-properties.ts", source],
    ["docs/data/unicode-strings-provenance.json", JSON.stringify(provenance, null, 2) + "\n"],
]) {
    const destination = resolve(root, name);
    if (process.argv.includes("--check")) {
        assert.equal(hash(readFileSync(destination)), hash(text), name);
    } else {
        writeFileSync(destination, text);
    }
}
console.log("Unicode 17 string properties:", counts);
