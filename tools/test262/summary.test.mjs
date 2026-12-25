import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import summary from "../../docs/data/test262-summary.json" with { type: "json" };

const limits = ["resource-limit", "timeout", "output-limit"];
const errors = ["input-error", "harness-error", "crash", "cancelled"];
const outcomes = ["pass", "fail", "skip", "unsupported", ...limits, ...errors];
const zeroCounts = Object.fromEntries(outcomes.map((name) => [name, 0]));

function sum(label, counts) {
    let total = 0;
    for (const [name, count] of Object.entries(counts)) {
        assert.ok(Number.isSafeInteger(count) && count >= 0, `${label} ${name}: ${count}`);
        total += count;
    }
    return total;
}

function checkBreakdown(label, counts, rows) {
    const totals = { ...zeroCounts };
    for (const row of rows) {
        assert.equal(sum(row.area, row.counts), row.total, row.area);
        for (const [name, count] of Object.entries(row.counts)) {
            assert.ok(outcomes.includes(name), `${row.area}: unknown outcome ${name}`);
            totals[name] += count;
        }
    }
    assert.deepEqual(totals, { ...zeroCounts, ...counts }, label);
}

test("full Test262 summary accounts for every variant, including skips", () => {
    const { counts, knownVariants, sections, groups, skips } = summary;
    assert.ok(Number.isSafeInteger(summary.discoveredFiles) && summary.discoveredFiles > 0);
    assert.equal(summary.selectedFiles, summary.discoveredFiles);
    assert.ok(summary.selectedFiles <= knownVariants);
    assert.equal(summary.unknownVariantFiles, 0);
    assert.equal(sum("outcomes", counts), knownVariants);
    assert.equal(sum("skips", skips), counts.skip ?? 0);
    checkBreakdown("all sections", counts, sections);

    const bySection = Object.groupBy(groups, ({ area }) => area.split("/")[0]);
    assert.deepEqual(Object.keys(bySection).sort(), sections.map(({ area }) => area).sort());
    assert.equal(new Set(groups.map(({ area }) => area)).size, groups.length, "duplicate group");
    for (const section of sections) {
        checkBreakdown(section.area, section.counts, bySection[section.area]);
    }
});

const number = (value) => value.toLocaleString("en-US");
const share = (value, total, digits) => ((100 * value) / total).toFixed(digits) + "%";

test("published Test262 headlines match the full summary", () => {
    const { counts, knownVariants } = summary;
    const files = ["README.md", "tools/test262/README.md", "docs/test262.md"];
    if (existsSync("BIG-WINS.md")) {
        files.push("BIG-WINS.md");
    }
    for (const file of files) {
        const text = readFileSync(file, "utf8");
        const headline = text.match(/([\d,]+)\s*\/\s*([\d,]+)\s+variants\s*\(([\d.]+%)\)/);
        assert.deepEqual(
            headline?.slice(1),
            [number(counts.pass), number(knownVariants), share(counts.pass, knownVariants, 2)],
            file,
        );
    }
});

function cells(line) {
    return line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
}

const tables = readFileSync("docs/test262.md", "utf8")
    .split(/\r?\n\s*\r?\n/)
    .filter((block) => block.startsWith("|"))
    .map((block) => block.split(/\r?\n/).map(cells));

function checkTable(label, expected) {
    // Historical comparisons have their own outcome tables with before/after columns.
    const rows = tables
        .filter(
            ([[first, second]]) =>
                first === label && (first !== "Outcome" || second === "Variants"),
        )
        .flatMap((table) => table.slice(2))
        .sort();
    assert.equal(rows.length, expected.length, label + " row count");
    for (const [index, row] of expected.sort().entries()) {
        assert.deepEqual(rows[index], row, label + " " + row[0]);
    }
}

test("Test262 outcome shares and skip reasons match the summary", () => {
    checkTable(
        "Outcome",
        outcomes.map((name) => {
            const count = summary.counts[name] ?? 0;
            return [name, number(count), share(count, summary.knownVariants, 2)];
        }),
    );
    checkTable(
        "Recorded reason",
        Object.entries(summary.skips).map(([reason, count]) => [reason, number(count)]),
    );
});

test("Test262 corpus sections and detailed area tables match the summary", () => {
    checkTable(
        "Corpus area",
        summary.sections.map(({ area, total, counts }) => {
            const pass = counts.pass ?? 0;
            return [area, share(pass, total, 1), `${number(pass)} / ${number(total)}`];
        }),
    );
    checkTable(
        "Area",
        summary.groups.map(({ area, total, counts }) => {
            const { pass = 0, fail = 0, skip = 0, unsupported = 0 } = counts;
            const combined = (names) => names.reduce((sum, name) => sum + (counts[name] ?? 0), 0);
            return [
                area.replace(/^(built-ins|language)\//, ""),
                share(pass, total, 1),
                ...[pass, fail, skip, unsupported, combined(limits), combined(errors)].map(number),
            ];
        }),
    );
});
