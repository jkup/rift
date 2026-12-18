declare function riftIcuCalendarFields(
    kind: number,
    year: number,
    month: number,
    day: number,
    output: (text: string) => void,
): number;

export type CalendarDateFields = {
    isoYear: number;
    isoMonth: number;
    isoDay: number;
    year: number;
    month: number;
    day: number;
    monthCode: string;
    era: string;
    eraYear: number;
    dayOfWeek: number;
    dayOfYear: number;
    daysInMonth: number;
    daysInYear: number;
    monthsInYear: number;
    inLeapYear: boolean;
};

function integerField(fields: string[], index: number): number {
    const text = fields[index];
    const negative = text.charAt(0) === "-";
    const start = negative ? 1 : 0;
    if (text.length === start) {
        throw new Error("invalid ICU4X calendar field");
    }
    // Decode the bridge's ASCII integer protocol directly: ScriptC lowers
    // Number(string) here through a dynamic constructor helper.
    let value = 0;
    for (let position = start; position < text.length; position++) {
        const digit = text.charCodeAt(position) - 48;
        if (digit < 0 || digit > 9) {
            throw new Error("invalid ICU4X calendar field");
        }
        value = value * 10 + digit;
        if (value > 2147483648) {
            throw new Error("ICU4X calendar field out of range");
        }
    }
    return negative ? -value : value;
}

// Internal numeric calendar kinds correspond to the pinned ICU4X C enum.
// Guest identifiers and coercions are handled before this stateless boundary.
export function calendarDateFields(
    kind: number,
    year: number,
    month: number,
    day: number,
): CalendarDateFields | null {
    for (const value of [kind, year, month, day]) {
        if (!Number.isInteger(value) || value < -2147483648 || value > 2147483647) {
            return null;
        }
    }
    let text = "";
    const status = riftIcuCalendarFields(kind, year, month, day, (value: string): void => {
        text = value;
    });
    if (status === 1) {
        return null;
    }
    if (status !== 0) {
        throw new Error("ICU4X calendar fields bridge failed");
    }
    const fields = text.split(",");
    if (fields.length !== 15 || (fields[14] !== "0" && fields[14] !== "1")) {
        throw new Error("invalid ICU4X calendar fields record");
    }
    return {
        isoYear: integerField(fields, 0),
        isoMonth: integerField(fields, 1),
        isoDay: integerField(fields, 2),
        year: integerField(fields, 3),
        month: integerField(fields, 4),
        day: integerField(fields, 5),
        monthCode: fields[6],
        era: fields[7],
        eraYear: integerField(fields, 8),
        dayOfWeek: integerField(fields, 9),
        dayOfYear: integerField(fields, 10),
        daysInMonth: integerField(fields, 11),
        daysInYear: integerField(fields, 12),
        monthsInYear: integerField(fields, 13),
        inLeapYear: fields[14] === "1",
    };
}
