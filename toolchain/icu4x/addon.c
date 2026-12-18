#include <node_api.h>
#include <stdint.h>
#include <stddef.h>
#include <stdlib.h>
#if defined(_WIN32)
// The MSVC-built Rust archive references this CRT marker. Zig's MinGW DLL
// link does not supply it; the ScriptC executable runtime already does.
__declspec(selectany) int _fltused = 0x9875;
#endif
typedef void (*RiftWrite)(const uint8_t*, size_t, void*);
int32_t rift_icu_locale(const uint8_t*, size_t, int32_t, RiftWrite, void*);
int32_t rift_icu_calendar(int32_t, int32_t, int32_t, RiftWrite, void*);
int32_t rift_icu_calendar_fields(int32_t, int32_t, int32_t, int32_t, RiftWrite, void*);
typedef struct NodeWrite {
    napi_env env;
    napi_value callback;
    napi_status status;
} NodeWrite;
static void write_text(const uint8_t* text, size_t length, void* context) {
    NodeWrite* write = context;
    napi_value string, receiver, result;
    write->status = napi_create_string_utf8(write->env, (const char*)text, length, &string);
    if (write->status != napi_ok) {
        return;
    }
    write->status = napi_get_undefined(write->env, &receiver);
    if (write->status != napi_ok) {
        return;
    }
    write->status = napi_call_function(write->env, receiver, write->callback, 1, &string, &result);
}
static napi_value bad_arguments(napi_env env) {
    napi_throw_type_error(env, NULL, "invalid ICU4X bridge arguments");
    return NULL;
}
static napi_value locale(napi_env env, napi_callback_info info) {
    napi_value args[3], result;
    size_t count = 3, length = 0;
    int32_t operation;
    if (napi_get_cb_info(env, info, &count, args, NULL, NULL) != napi_ok || count != 3 ||
        napi_get_value_string_utf8(env, args[0], NULL, 0, &length) != napi_ok ||
        napi_get_value_int32(env, args[1], &operation) != napi_ok) {
        return bad_arguments(env);
    }
    char* input = malloc(length + 1);
    if (input == NULL) {
        napi_throw_error(env, NULL, "ICU4X allocation failed");
        return NULL;
    }
    if (napi_get_value_string_utf8(env, args[0], input, length + 1, &length) != napi_ok) {
        free(input);
        return bad_arguments(env);
    }
    NodeWrite write = {env, args[2], napi_ok};
    int32_t status = rift_icu_locale((uint8_t*)input, length, operation, write_text, &write);
    free(input);
    if (write.status != napi_ok) {
        return NULL;
    }
    if (napi_create_int32(env, status, &result) != napi_ok) {
        return NULL;
    }
    return result;
}
static napi_value calendar(napi_env env, napi_callback_info info) {
    napi_value args[4], result;
    size_t count = 4;
    int32_t year, month, day;
    if (napi_get_cb_info(env, info, &count, args, NULL, NULL) != napi_ok || count != 4 ||
        napi_get_value_int32(env, args[0], &year) != napi_ok ||
        napi_get_value_int32(env, args[1], &month) != napi_ok ||
        napi_get_value_int32(env, args[2], &day) != napi_ok) {
        return bad_arguments(env);
    }
    NodeWrite write = {env, args[3], napi_ok};
    int32_t status = rift_icu_calendar(year, month, day, write_text, &write);
    if (write.status != napi_ok) {
        return NULL;
    }
    if (napi_create_int32(env, status, &result) != napi_ok) {
        return NULL;
    }
    return result;
}
static napi_value calendar_fields(napi_env env, napi_callback_info info) {
    napi_value args[5], result;
    size_t count = 5;
    int32_t kind, year, month, day;
    if (napi_get_cb_info(env, info, &count, args, NULL, NULL) != napi_ok || count != 5 ||
        napi_get_value_int32(env, args[0], &kind) != napi_ok ||
        napi_get_value_int32(env, args[1], &year) != napi_ok ||
        napi_get_value_int32(env, args[2], &month) != napi_ok ||
        napi_get_value_int32(env, args[3], &day) != napi_ok) {
        return bad_arguments(env);
    }
    NodeWrite write = {env, args[4], napi_ok};
    int32_t status = rift_icu_calendar_fields(kind, year, month, day, write_text, &write);
    if (write.status != napi_ok) {
        return NULL;
    }
    if (napi_create_int32(env, status, &result) != napi_ok) {
        return NULL;
    }
    return result;
}
static napi_value initialize(napi_env env, napi_value exports) {
    napi_value function;
    if (napi_create_function(env, "locale", NAPI_AUTO_LENGTH, locale, NULL, &function) != napi_ok ||
        napi_set_named_property(env, exports, "locale", function) != napi_ok ||
        napi_create_function(env, "calendar", NAPI_AUTO_LENGTH, calendar, NULL, &function) != napi_ok ||
        napi_set_named_property(env, exports, "calendar", function) != napi_ok ||
        napi_create_function(env, "calendarFields", NAPI_AUTO_LENGTH, calendar_fields, NULL, &function) != napi_ok ||
        napi_set_named_property(env, exports, "calendarFields", function) != napi_ok) {
        return NULL;
    }
    return exports;
}
NAPI_MODULE(icu4x_probe, initialize)
