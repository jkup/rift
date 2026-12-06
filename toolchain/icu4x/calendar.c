#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include "Calendar.h"
#include "Date.h"
#include "IsoDate.h"

typedef void (*RiftWrite)(const uint8_t*, size_t, void*);

static int valid_calendar_kind(int32_t kind) {
    switch (kind) {
        case CalendarKind_Iso:
        case CalendarKind_Gregorian:
        case CalendarKind_Buddhist:
        case CalendarKind_Japanese:
        case CalendarKind_JapaneseExtended:
        case CalendarKind_Ethiopian:
        case CalendarKind_EthiopianAmeteAlem:
        case CalendarKind_Indian:
        case CalendarKind_Coptic:
        case CalendarKind_Dangi:
        case CalendarKind_Chinese:
        case CalendarKind_Hebrew:
        case CalendarKind_HijriTabularTypeIIFriday:
        case CalendarKind_HijriTabularTypeIIThursday:
        case CalendarKind_HijriUmmAlQura:
        case CalendarKind_Persian:
        case CalendarKind_Roc:
        case CalendarKind_HijriSimulatedMecca:
        case CalendarKind_Julian:
            return 1;
        default:
            return 0;
    }
}

static int32_t write_calendar_fields(const Date* date, RiftWrite output, void* context) {
    IsoDate* iso = icu4x_Date_to_iso_mv1(date);
    DiplomatWrite* era = diplomat_buffer_write_create(32);
    DiplomatWrite* code = diplomat_buffer_write_create(8);
    icu4x_Date_era_mv1(date, era);
    icu4x_Date_month_code_mv1(date, code);
    char buffer[256];
    int length = snprintf(buffer, sizeof(buffer), "%d,%u,%u,%d,%u,%u,%.*s,%.*s,%d,%d,%u,%u,%u,%u,%d",
        icu4x_IsoDate_year_mv1(iso), icu4x_IsoDate_month_mv1(iso), icu4x_IsoDate_day_of_month_mv1(iso),
        icu4x_Date_extended_year_mv1(date), icu4x_Date_ordinal_month_mv1(date), icu4x_Date_day_of_month_mv1(date),
        (int)diplomat_buffer_write_len(code), diplomat_buffer_write_get_bytes(code),
        (int)diplomat_buffer_write_len(era), diplomat_buffer_write_get_bytes(era),
        icu4x_Date_era_year_or_related_iso_mv1(date), icu4x_Date_weekday_mv1(date),
        icu4x_Date_day_of_year_mv1(date), icu4x_Date_days_in_month_mv1(date),
        icu4x_Date_days_in_year_mv1(date), icu4x_Date_months_in_year_mv1(date),
        icu4x_Date_is_in_leap_year_mv1(date));
    int32_t status = era->grow_failed || code->grow_failed || length < 0 || (size_t)length >= sizeof(buffer) ? 2 : 0;
    diplomat_buffer_write_destroy(code);
    diplomat_buffer_write_destroy(era);
    icu4x_IsoDate_destroy_mv1(iso);
    if (status == 0) {
        output((const uint8_t*)buffer, (size_t)length, context);
    }
    return status;
}

int32_t rift_icu_calendar_fields(int32_t kind, int32_t year, int32_t month, int32_t day,
                               RiftWrite output, void* context) {
    if (!valid_calendar_kind(kind)) {
        return 3;
    }
    if (month < 1 || month > 12 || day < 1 || day > 31) {
        return 1;
    }
    Calendar* iso = icu4x_Calendar_create_mv1(CalendarKind_Iso);
    DateFields fields = {0};
    fields.extended_year.ok = year;
    fields.extended_year.is_ok = true;
    fields.ordinal_month.ok = (uint8_t)month;
    fields.ordinal_month.is_ok = true;
    fields.day.ok = (uint8_t)day;
    fields.day.is_ok = true;
    DateFromFieldsOptions options = {0};
    // The convenience ISO constructor restricts years to ±9999. The fields API
    // supports ICU4X's fundamental range, which contains Temporal's full range.
    icu4x_Date_from_fields_in_calendar_mv1_result result = icu4x_Date_from_fields_in_calendar_mv1(fields, options, iso);
    icu4x_Calendar_destroy_mv1(iso);
    if (!result.is_ok) {
        return 1;
    }
    Calendar* calendar = icu4x_Calendar_create_mv1((CalendarKind)kind);
    Date* date = icu4x_Date_to_calendar_mv1(result.ok, calendar);
    icu4x_Date_destroy_mv1(result.ok);
    icu4x_Calendar_destroy_mv1(calendar);
    int32_t status = write_calendar_fields(date, output, context);
    icu4x_Date_destroy_mv1(date);
    return status;
}
