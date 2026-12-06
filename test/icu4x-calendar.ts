import { calendarDateFields } from "../src/temporal/calendar-backend.js";

function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}

const hebrew = calendarDateFields(11, 2024, 10, 3);
check(hebrew !== null, "Hebrew conversion");
if (hebrew !== null) {
    check(hebrew.year === 5785 && hebrew.month === 1 && hebrew.day === 1, "Rosh Hashanah date");
    check(
        hebrew.monthCode === "M01" && hebrew.era === "am" && hebrew.eraYear === 5785,
        "Hebrew codes",
    );
    check(hebrew.dayOfWeek === 4 && hebrew.dayOfYear === 1, "Hebrew weekday/year day");
    check(
        hebrew.daysInMonth === 30 &&
            hebrew.daysInYear === 355 &&
            hebrew.monthsInYear === 12 &&
            !hebrew.inLeapYear,
        "Hebrew year structure",
    );
}
const leap = calendarDateFields(11, 2024, 2, 10);
check(
    leap !== null &&
        leap.year === 5784 &&
        leap.month === 6 &&
        leap.day === 1 &&
        leap.monthCode === "M05L" &&
        leap.monthsInYear === 13 &&
        leap.inLeapYear,
    "Hebrew leap Adar",
);
const japanese = calendarDateFields(3, 2019, 5, 1);
check(
    japanese !== null &&
        japanese.year === 2019 &&
        japanese.era === "reiwa" &&
        japanese.eraYear === 1,
    "Japanese era boundary",
);
const previousEra = calendarDateFields(3, 2019, 4, 30);
check(
    previousEra !== null && previousEra.era === "heisei" && previousEra.eraYear === 31,
    "Japanese previous era",
);
const chinese = calendarDateFields(10, 2023, 3, 22);
check(
    chinese !== null &&
        chinese.year === 2023 &&
        chinese.month === 3 &&
        chinese.day === 1 &&
        chinese.monthCode === "M02L" &&
        chinese.era === "",
    "Chinese leap month",
);
const buddhist = calendarDateFields(2, 2024, 10, 3);
check(
    buddhist !== null &&
        buddhist.year === 2567 &&
        buddhist.month === 10 &&
        buddhist.day === 3 &&
        buddhist.era === "be",
    "Buddhist offset",
);

for (const kind of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19]) {
    for (const date of [
        [-271821, 4, 19],
        [275760, 9, 13],
        [0, 2, 29],
        [-1, 12, 31],
    ]) {
        const fields = calendarDateFields(kind, date[0], date[1], date[2]);
        check(fields !== null, "date rejected inside Temporal range");
        if (fields !== null) {
            check(
                fields.isoYear === date[0] &&
                    fields.isoMonth === date[1] &&
                    fields.isoDay === date[2],
                "calendar round trip changed ISO date",
            );
            check(
                fields.day >= 1 &&
                    fields.day <= fields.daysInMonth &&
                    fields.month >= 1 &&
                    fields.month <= fields.monthsInYear &&
                    fields.dayOfYear <= fields.daysInYear,
                "calendar field consistency",
            );
        }
    }
}
for (const date of [
    [2023, 2, 29],
    [2024, 0, 1],
    [2024, 257, 1],
    [2024, 1, 257],
    [4294969320, 1, 1],
    [2024.5, 1, 1],
    [NaN, 1, 1],
]) {
    check(
        calendarDateFields(11, date[0], date[1], date[2]) === null,
        "invalid date accepted or wrapped",
    );
}
console.log("ICU4X calendar fields passed");
