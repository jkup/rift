# ICU4X integration

Rift pins ICU4X 2.4.0 and its compiled locale data. Node and ScriptC call the same
C bridge, linked to the same upstream static library. Node uses a Node-API addon;
ScriptC uses a signature-only FFI manifest. Neither path calls the host's Intl
implementation or evaluates generated JavaScript.

Normal Realm construction leaves Intl uninstalled. The optional Test262 profile
(`npm run test262 -- --intl-locale --filter intl402/`) and integration suite
install it explicitly to test locale-list canonicalization and the Locale
constructor, accessors, maximize/minimize and toString. The text and week
information methods use ICU4X directionality and week data. The other five
information methods use pinned CLDR and IANA tables. Formatters and Collator
are still unavailable. The bridge probe also checks Hebrew
calendar conversion, invalid inputs and nested callbacks. Guest argument conversion,
observable option reads, exceptions and object identity remain in Rift.

The calendar fields bridge converts ISO dates to ICU4X calendar fields, including
month codes, era years and year/month lengths. It uses the field constructor:
ICU4X's convenience ISO constructor deliberately limits input years to ±9999,
whereas its field constructor supports the range Temporal needs. The dedicated
calendar probe checks leap months, Japanese era boundaries, invalid inputs and
round trips at Temporal's date limits across all 19 exposed ICU4X calendar kinds.
These conversions are not yet wired into guest Temporal objects.

## Build and verify

Install the pinned [ScriptC toolchain](../scriptc/README.md), then run:

```sh
npm run setup:icu4x
npm run typecheck
npm run test:icu4x
```

Setup downloads only official Unicode ICU4X and Node release artifacts, checking
every SHA-256 from `source.json` before use. It extracts C declarations and Node
headers, compiles the bridge and addon with the pinned Zig, and writes the FFI
manifest and artifact hashes under `build/icu4x/<platform>-<arch>/`. Cached
downloads are reverified. The Node preloader, probes and optional Test262 profile
check the platform, C sources, input pins, library hash, FFI declarations and artifacts
before selecting the bindings used by each entry point. Rerun setup after
changing the bridge or moving a checkout. Rust is not required for this prebuilt-library route.

The test builds a fresh static-only executable and independently verifies zero
dynamic statements. Both hosts must match literal expected output. The report is
`build/icu4x/<platform>-<arch>/validation.json`.

An individual probe can be selected with `npm run test:icu4x -- icu4x-calendar`
(or `icu4x-bridge`, `intl-locale`). Its report is `<probe>-validation.json` in the
same directory. Each entry uses only its required FFI declarations because the
pinned compiler rejects manifest bindings absent from a program.

The Node test preloads `tools/icu4x-node.mjs`, which verifies the addon hash and
installs the host-only FFI functions. These are never exposed as guest globals.
The callback ABI borrows input bytes and copies output strings during the call;
the bridge releases ICU4X objects before returning and retains no Realm state.

The manifest includes upstream libraries for Windows x64, Linux x64, and macOS
x64/arm64. The bridge, locale and calendar probes have passed on Windows x64
and macOS arm64. Linux x64 and macOS x64 still require platform verification.
The Windows Node addon supplies the `_fltused` CRT
marker needed when linking the upstream MSVC Rust archive through Zig's MinGW
driver. ScriptC's executable runtime already provides that marker.

## Provenance

- [ICU4X 2.4.0 release](https://github.com/unicode-org/icu4x/releases/tag/icu%402.4.0)
- [ICU4X C API source](https://github.com/unicode-org/icu4x/tree/icu%402.4.0/ffi/capi)
- [Unicode License](https://github.com/unicode-org/icu4x/blob/icu%402.4.0/LICENSE)
- [Node-API](https://nodejs.org/docs/latest-v24.x/api/n-api.html)

ICU4X's license is extracted alongside its headers. Distributed packages must
include that license. Node headers are build inputs; guest execution uses neither
Node's locale data nor Node's private ICU ABI. Keep the library, generated C
declarations and compiled data at the same pinned release.

ICU4X's canonicalizer does not yet apply BCP47 extension value aliases
([upstream issue #746](https://github.com/unicode-org/icu4x/issues/746)). Rift
supplements it with 61 aliases generated from CLDR 49, pinned by revision and file
hash in `tools/locale-alias-inputs.json`. The generator accepts a directory
containing those exact source files:

```sh
node tools/generate-locale-aliases.mjs build/cldr-bcp47
node tools/generate-locale-aliases.mjs build/cldr-bcp47 --check
```

The generated table, provenance and license are checked in. This supplement
preserves private-use subtags and applies `true` elision only to a whole Unicode
extension value. Additional ECMA-402 adaptations preserve five-to-eight-letter
language subtags and embedded `true` subtags, both of which ICU4X's locale model
handles differently. The likely-subtag adapter completes ICU4X 2.4's missing
bare-`und` fallback using the default from the pinned CLDR `likelySubtags.xml`.
ICU4X still supplies structural validation, language aliases and the remaining
likely-subtag lookups. Each adaptation has literal Node/native regression checks.

## Regenerating locale information

Calendar, hour cycle and week preferences use CLDR 49. Time zone lookup uses
the [pinned IANA release](../../docs/data/iana-timezone-identifiers-provenance.json).
Place the [CLDR supplemental file](https://raw.githubusercontent.com/unicode-org/cldr/96e54b273d2da4ec6fbad350ba19ff23fa24a588/common/supplemental/supplementalData.xml)
and [IANA zone.tab](https://raw.githubusercontent.com/eggert/tz/2026f/zone.tab)
in `build/locale-data/`. For numbering systems and collation types, use the
`common/` directory from the same [CLDR revision](../../tools/locale-alias-inputs.json).
The generators check the input hashes before writing. Use `--check` for a
read-only comparison with the committed tables.

```sh
node tools/generate-locale-info.mjs build/locale-data --check
node tools/generate-locale-language-info.mjs /path/to/cldr/common --check
```

The tables contain preference lists and exceptions to language prefix lookup.
Each call builds a fresh guest array. Time zones require an explicit region
and never infer one from a likely subtag.
