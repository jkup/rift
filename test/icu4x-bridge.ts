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
export {};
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
