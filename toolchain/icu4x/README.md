# ICU4X integration

Rift pins ICU4X 2.4.0 and its compiled locale data. Node and ScriptC call the same
C bridge, linked to the same upstream static library. Node uses a Node-API addon;
ScriptC uses a signature-only FFI manifest. Neither path calls the host's Intl
implementation or evaluates generated JavaScript.

The initial bridge is an integration prerequisite, not guest Intl support. Its
probe checks locale canonicalization, likely subtags, Hebrew calendar conversion,
invalid inputs and nested callbacks. Guest argument conversion, observable option
reads, exceptions and object identity remain Rift's responsibility.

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
downloads are reverified. Rust is not required for this prebuilt-library route.

The test builds a fresh static-only executable and independently verifies zero
dynamic statements. Both hosts must match literal expected output. The report is
`build/icu4x/<platform>-<arch>/validation.json`.

The Node test preloads `tools/icu4x-node.mjs`, which verifies the addon hash and
installs the host-only FFI functions. These are never exposed as guest globals.
The callback ABI borrows input bytes and copies output strings during the call;
the bridge releases ICU4X objects before returning and retains no Realm state.

The manifest includes upstream libraries for Windows x64, Linux x64, and macOS
x64/arm64. Windows x64 is the validated configuration; the other host builds still
require platform verification. The Windows Node addon supplies the `_fltused` CRT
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
preserves private-use subtags and applies `true` elision only to Unicode extension
values. It does not replace ICU4X's parsing, language aliases or likely subtags.
