import { canonicalLocaleId } from "../src/intl/locale-id.js";

declare function riftIcuLocale(
    input: string,
    operation: number,
    output: (text: string) => void,
): number;
declare function riftIcuCalendar(
    year: number,
    month: number,
    day: number,
    output: (text: string) => void,
): number;
function locale(input: string, operation: number, expected: string): void {
    let actual = "missing";
    const status = riftIcuLocale(input, operation, (text: string): void => {
        actual = text;
    });
    if (status !== 0 || actual !== expected) {
        throw new Error("locale mismatch: " + actual);
    }
    console.log(actual);
}
locale("iw-IL", 0, "he-IL");
locale("zh-TW", 1, "zh-Hant-TW");
locale("en-Latn-US", 2, "en");
let actual = "missing";
const status = riftIcuCalendar(2024, 10, 3, (text: string): void => {
    actual = text;
});
if (status !== 0 || actual !== "5785/1/1") {
    throw new Error("calendar mismatch: " + actual);
}
console.log(actual);
const invalid = riftIcuLocale("en-@", 0, (_text: string): void => {
    throw new Error("invalid locale called output");
});
if (invalid !== 1) {
    throw new Error("invalid locale accepted");
}
if (
    riftIcuLocale("en", 9, (_text: string): void => {
        throw new Error("unknown operation called output");
    }) !== 3
) {
    throw new Error("unknown locale operation accepted");
}
if (
    riftIcuCalendar(2024, 257, 1, (_text: string): void => {
        throw new Error("invalid date called output");
    }) !== 1
) {
    throw new Error("date input wrapped at the native boundary");
}
let nested = "";
const outer = riftIcuLocale("iw", 0, (text: string): void => {
    nested = text;
    const inner = riftIcuLocale("zh", 1, (value: string): void => {
        nested += ":" + value;
    });
    if (inner !== 0) {
        throw new Error("nested native call failed");
    }
});
if (outer !== 0 || nested !== "he:zh-Hans-CN") {
    throw new Error("native callback context was not isolated");
}
console.log("ICU4X bridge passed");

for (const pair of [
    ["en-u-ca-islamicc", "en-u-ca-islamic-civil"],
    ["en-u-ca-ethiopic-amete-alem", "en-u-ca-ethioaa"],
    ["en-u-kn-yes-kf-yes", "en-u-kf-yes-kn"],
    ["en-u-ks-primary", "en-u-ks-level1"],
    ["en-u-ms-imperial", "en-u-ms-uksystem"],
    ["und-u-tz-eire", "und-u-tz-iedub"],
    ["und-u-tz-cnckg", "und-u-tz-cnsha"],
    ["sl-t-sl-rozaj-biske-1994", "sl-t-sl-1994-biske-rozaj"],
    ["DE-T-M0-DIN-K0-QWERTZ", "de-t-k0-qwertz-m0-din"],
    ["und-Latn-t-und-hani-m0-names", "und-Latn-t-und-hani-m0-prprname"],
    ["en-t-m0-true", "en-t-m0-true"],
    ["en-u-attr-attr-kn-true-kn-false", "en-u-attr-kn"],
    ["ABCDE-latn-us-u-ca-true-foo", "abcde-Latn-US-u-ca-true-foo"],
    ["en-t-abcdefgh-latn-us-m0-names", "en-t-abcdefgh-latn-us-m0-prprname"],
    ["en-u-kn-foo-true-z-bar-x-private", "en-u-kn-foo-true-z-bar-x-private"],
    ["en-u-kn-foo-true-kn-false", "en-u-kn-foo-true"],
    ["en-u-kn-false-kn-foo-true", "en-u-kn-false"],
    ["en-u-kn-true-true", "en-u-kn-true-true"],
    ["en-x-u-ca-islamicc", "en-x-u-ca-islamicc"],
    ["en-a-foo-u-ca-islamicc-x-kn-yes", "en-a-foo-u-ca-islamic-civil-x-kn-yes"],
]) {
    const actual = canonicalLocaleId(pair[0]);
    if (actual !== pair[1]) {
        throw new Error("canonicalization mismatch: " + pair[0] + " => " + actual);
    }
    if (canonicalLocaleId(pair[1]) !== pair[1]) {
        throw new Error("canonicalization is not idempotent: " + pair[1]);
    }
}
for (const invalid of [
    "",
    "root",
    "en_US",
    "en-@",
    "en-u-a0-foo",
    "en-a-foo-a-bar",
    "de-1901-1901",
    "x-en",
    "en-\u0000-US",
    "en-\ud800",
]) {
    if (canonicalLocaleId(invalid) !== null) {
        throw new Error("accepted invalid locale: " + invalid);
    }
}
console.log("ICU4X locale aliases passed");

for (const pair of [
    ["und", "en-Latn-US", "en"],
    ["und-AQ", "en-Latn-AQ", "en-AQ"],
    ["und-fonipa-u-kn-foo-true", "en-Latn-US-fonipa-u-kn-foo-true", "en-fonipa-u-kn-foo-true"],
    ["abcde", "abcde", "abcde"],
    ["abcde-Latn-US", "abcde-Latn-US", "abcde-Latn-US"],
]) {
    if (canonicalLocaleId(pair[0], 1) !== pair[1] || canonicalLocaleId(pair[0], 2) !== pair[2]) {
        throw new Error("likely-subtag mismatch: " + pair[0]);
    }
}
