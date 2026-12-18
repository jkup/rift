#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include "Locale.h"
#include "LocaleCanonicalizer.h"
#include "LocaleExpander.h"
#include "Calendar.h"
#include "Date.h"

typedef void (*RiftWrite)(const uint8_t*, size_t, void*);

int32_t rift_icu_locale(const uint8_t* input, size_t length, int32_t operation,
                      RiftWrite output, void* context) {
    if (operation < 0 || operation > 2) {
        return 3;
    }
    DiplomatStringView view = {(const char*)input, length};
    icu4x_Locale_from_string_mv1_result parsed = icu4x_Locale_from_string_mv1(view);
    if (!parsed.is_ok) {
        return 1;
    }
    Locale* locale = parsed.ok;
    LocaleCanonicalizer* canonicalizer = icu4x_LocaleCanonicalizer_create_extended_mv1();
    icu4x_LocaleCanonicalizer_canonicalize_mv1(canonicalizer, locale);
    icu4x_LocaleCanonicalizer_destroy_mv1(canonicalizer);
    if (operation == 1 || operation == 2) {
        LocaleExpander* expander = icu4x_LocaleExpander_create_extended_mv1();
        if (operation == 1) {
            icu4x_LocaleExpander_maximize_mv1(expander, locale);
        } else {
            icu4x_LocaleExpander_minimize_mv1(expander, locale);
        }
        icu4x_LocaleExpander_destroy_mv1(expander);
    }
    DiplomatWrite* writer = diplomat_buffer_write_create(length + 64);
    icu4x_Locale_to_string_mv1(locale, writer);
    icu4x_Locale_destroy_mv1(locale);
    int32_t status = writer->grow_failed ? 2 : 0;
    if (status == 0) {
        output((const uint8_t*)diplomat_buffer_write_get_bytes(writer),
               diplomat_buffer_write_len(writer), context);
    }
    diplomat_buffer_write_destroy(writer);
    return status;
}

int32_t rift_icu_calendar(int32_t year, int32_t month, int32_t day,
                        RiftWrite output, void* context) {
    if (month < 1 || month > 12 || day < 1 || day > 31) {
        return 1;
    }
    Calendar* calendar = icu4x_Calendar_create_mv1(CalendarKind_Hebrew);
    icu4x_Date_from_iso_in_calendar_mv1_result result = icu4x_Date_from_iso_in_calendar_mv1(year, (uint8_t)month, (uint8_t)day, calendar);
    icu4x_Calendar_destroy_mv1(calendar);
    if (!result.is_ok) {
        return 1;
    }
    Date* date = result.ok;
    char buffer[128];
    int length = snprintf(buffer, sizeof(buffer), "%d/%u/%u", icu4x_Date_extended_year_mv1(date), icu4x_Date_ordinal_month_mv1(date), icu4x_Date_day_of_month_mv1(date));
    icu4x_Date_destroy_mv1(date);
    output((const uint8_t*)buffer, (size_t)length, context);
    return 0;
}
