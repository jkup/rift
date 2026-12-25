#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#include <string.h>
#include "Locale.h"
#include "LocaleCanonicalizer.h"
#include "LocaleExpander.h"
#include "LocaleDirectionality.h"
#include "WeekInformation.h"
#include "Calendar.h"
#include "Date.h"

typedef void (*RiftWrite)(const uint8_t*, size_t, void*);

static int32_t text_direction(const Locale* locale, RiftWrite output, void* context) {
    LocaleDirectionality* data = icu4x_LocaleDirectionality_create_extended_mv1();
    LocaleDirection direction = icu4x_LocaleDirectionality_get_mv1(data, locale);
    icu4x_LocaleDirectionality_destroy_mv1(data);
    const char* text = "unknown";
    if (direction == LocaleDirection_LeftToRight) {
        text = "ltr";
    } else if (direction == LocaleDirection_RightToLeft) {
        text = "rtl";
    }
    output((const uint8_t*)text, strlen(text), context);
    return 0;
}

static int32_t week_info(const Locale* locale, RiftWrite output, void* context) {
    icu4x_WeekInformation_create_mv1_result result = icu4x_WeekInformation_create_mv1(locale);
    if (!result.is_ok) {
        return 2;
    }
    // One ASCII digit per day. ICU4X's iterator starts at the locale's first
    // weekday, but ECMA-402 requires the weekend in ascending ISO weekday order.
    uint8_t days[8];
    days[0] = '0' + icu4x_WeekInformation_first_weekday_mv1(result.ok);
    size_t length = 1;
    for (int day = Weekday_Monday; day <= Weekday_Sunday; day++) {
        if (icu4x_WeekInformation_is_weekend_mv1(result.ok, (Weekday)day)) {
            days[length++] = '0' + day;
        }
    }
    icu4x_WeekInformation_destroy_mv1(result.ok);
    output(days, length, context);
    return 0;
}

int32_t rift_icu_locale(const uint8_t* input, size_t length, int32_t operation,
                      RiftWrite output, void* context) {
    if (operation < 0 || operation > 4) {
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
    if (operation == 3 || operation == 4) {
        int32_t status = operation == 3 ? text_direction(locale, output, context)
                                        : week_info(locale, output, context);
        icu4x_Locale_destroy_mv1(locale);
        return status;
    }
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
