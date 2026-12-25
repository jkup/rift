import { dateEpochFromLocalTime } from "./date-time-zone.js";
import type { TemporalTimeZone } from "./temporal/temporal-time-zone-operations.js";
import { dateMakeDay } from "./date-calendar.js";
import { dateMakeDate, dateMakeTime, dateTimeClip } from "./date-time.js";
import { parseUTCOffset } from "./time-zone/utc-offset.js";

export interface ParsedDateISO {
    readonly time: number;
    readonly offsetMilliseconds: number | null;
}

type DateGrammar = "iso" | "date-parse";

class DateCursor {
    index = 0;
    readonly text: string;

    constructor(text: string) {
        this.text = text;
    }

    take(separator: string): boolean {
        if (this.text.charAt(this.index) !== separator) {
            return false;
        }
        this.index++;
        return true;
    }

    digits(minimum: number, maximum: number, precision = maximum): number {
        const start = this.index;
        let value = 0;
        while (this.index < this.text.length && this.index - start < maximum) {
            const code = this.text.charCodeAt(this.index);
            if (code < 48 || code > 57) {
                break;
            }
            if (this.index - start < precision) {
                value = value * 10 + code - 48;
            }
            this.index++;
        }
        return this.index - start >= minimum ? value : -1;
    }

    milliseconds(grammar: DateGrammar): number {
        if (grammar === "iso") {
            return this.digits(3, 3);
        }
        // Date.parse pads short fractions and discards digits past millisecond precision.
        const start = this.index;
        const value = this.digits(1, this.text.length, 3);
        const count = this.index - start;
        return count >= 3 ? value : value * Math.pow(10, 3 - count);
    }
}

export function parseDateISOFields(
    text: string,
    grammar: DateGrammar = "iso",
): ParsedDateISO | null {
    // Date.parse also accepts a complete calendar date and a space-separated
    // clock with one- or two-digit fields. Keep the T form fixed-width.
    const space = grammar === "date-parse" && text.includes(" ");
    const width = space ? 1 : 2;
    const cursor = new DateCursor(text);
    const negative = cursor.take("-");
    const expanded = negative || cursor.take("+");
    let year = expanded ? cursor.digits(6, 6) : cursor.digits(4, 4);
    if (year < 0 || (negative && year === 0)) {
        return null;
    }
    if (negative) {
        year = -year;
    }
    let month = 1,
        day = 1,
        hour = 0,
        minute = 0,
        second = 0,
        millisecond = 0;
    let offset: number | null = 0;
    if (cursor.take("-")) {
        month = cursor.digits(width, 2);
        if (month < 1 || month > 12) {
            return null;
        }
        if (cursor.take("-")) {
            day = cursor.digits(width, 2);
            if (day < 1 || day > 31) {
                return null;
            }
        } else if (space) {
            return null;
        }
    } else if (space) {
        return null;
    }
    if (cursor.take(space ? " " : "T")) {
        offset = null;
        hour = cursor.digits(width, 2);
        if (hour < 0 || hour > 24 || !cursor.take(":")) {
            return null;
        }
        minute = cursor.digits(width, 2);
        if (minute < 0 || minute > 59) {
            return null;
        }
        if (cursor.take(":")) {
            second = cursor.digits(width, 2);
            if (second < 0 || second > 59) {
                return null;
            }
            if (cursor.take(".")) {
                millisecond = cursor.milliseconds(grammar);
                if (millisecond < 0) {
                    return null;
                }
            }
        }
        if (hour === 24 && (minute !== 0 || second !== 0 || millisecond !== 0)) {
            return null;
        }
        if (cursor.take("Z")) {
            offset = 0;
        } else if (cursor.index < text.length) {
            const suffix = text.slice(cursor.index);
            if (!space && (suffix.length !== 6 || suffix.charAt(3) !== ":")) {
                return null;
            }
            const parsed = parseUTCOffset(suffix, false);
            if (parsed === null) {
                return null;
            }
            offset = Number(parsed / 1000000n);
            cursor.index = text.length;
        }
    }
    if (cursor.index !== text.length) {
        return null;
    }
    return {
        time: dateMakeDate(
            dateMakeDay(year, month - 1, day),
            dateMakeTime(hour, minute, second, millisecond),
        ),
        offsetMilliseconds: offset,
    };
}

export function parseDateISO(
    text: string,
    zone: TemporalTimeZone | null = null,
    grammar: DateGrammar = "iso",
): number {
    const fields = parseDateISOFields(text, grammar);
    if (fields === null) {
        return NaN;
    }
    if (fields.offsetMilliseconds === null && zone !== null) {
        return dateEpochFromLocalTime(fields.time, zone);
    }
    return dateTimeClip(fields.time - (fields.offsetMilliseconds ?? 0));
}
