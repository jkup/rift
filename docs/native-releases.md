# Native release packages

Native packaging targets Windows x64, Linux x64, and macOS Apple Silicon (arm64)
and Intel (x64). The release workflow creates a draft preview only after all four
targets succeed. Published downloads are on
[GitHub Releases](https://github.com/jkup/rift/releases); each release lists its
available platforms. Drafts are visible only to repository collaborators.

Release capabilities belong to the source revision recorded in each archive's
`manifest.json`. The README currently links the **2026-11-20.4 historical preview**,
which predates ArrayBuffer, DataView, typed arrays and async Test262 completion.
The [current Test262 report](test262.md) applies to the source revision it names.
[Build from source](../README.md#run-from-source) for newer features. Published
archives stay unchanged when the source or documentation changes.

## Download and run

Choose `rift-<version>-win32-x64.zip` for Windows or
`rift-<version>-linux-x64.tar.gz` for Linux. macOS archives use `darwin-arm64`
for Apple Silicon or `darwin-x64` for Intel. Download the matching `.sha256` file too.
Verify the archive before extracting it:

```powershell
# Windows: compare this hash with the value in the downloaded .sha256 file.
Get-FileHash .\rift-<version>-win32-x64.zip -Algorithm SHA256
```

```sh
# Linux: run alongside both downloaded files.
sha256sum --check rift-<version>-linux-x64.tar.gz.sha256
```

Replace `<version>` with the release's version. Extract the entire archive and
open a terminal inside the extracted directory. On Windows:

```powershell
.\rift.exe examples/counter.js
.\rift.exe -e "console.log(6 * 7);"
.\rift.exe --help
```

On Linux or macOS:

```sh
./rift examples/counter.js
./rift -e 'console.log(6 * 7);'
./rift --help
```

The counter prints `total 36`, `next 14`, and `same object true`; the inline
program prints `42`. Node.js, npm, ScriptC and Zig are not required to run the
executable. These are unsigned preview binaries. Windows builds target x64;
Linux packages target glibc 2.34 or later rather than musl (Alpine). The workflow uses Windows
Server 2022 and Ubuntu 22.04; compatibility with other OS versions is not
established by those jobs. macOS builds target macOS 14 or later and are tested
on macOS 15 runners. They are not Developer ID signed or notarized; macOS may
require approval in Privacy & Security when running a downloaded preview.
On macOS, verify downloads with `shasum -a 256 -c <archive>.sha256`.

Rift runs scripts and does not provide Node or browser APIs. Node and native builds
from the same source revision implement the same feature set, subject to
[documented limits](architecture.md#supported-features-and-limits) and lane-specific
bugs. For an older package, consult its bundled docs and recorded source revision.

## Build a package locally

Use a clean checkout with Node 24 or later, dependencies installed with `npm ci`,
the [patched compiler](../toolchain/scriptc/README.md) and Zig 0.16.0 on PATH.
Linux setup also needs Clang and system C development tools; packaging needs
`readelf` from binutils (`sudo apt-get install clang build-essential binutils`
on Ubuntu). Then run:

```sh
npm run package:native -- v0.1.0-preview.1
```

The version is a filename-safe label; packaging does not create a tag or publish
anything. An optional second argument chooses the output directory. Existing
release assets are never overwritten. The default output is `build/releases/`:

- A ZIP (Windows) or compressed tar archive (Linux and macOS), containing the executable,
  counter example, documentation, licenses and `manifest.json`.
- An archive `.sha256` file.
- A platform-specific JSON report with compiler, coverage and smoke-test results.

The command runs the full compiler probe suite under Node and native execution,
then builds only the CLI with `--tier static-only` and checks its separate
coverage report for zero dynamic statements. It extracts the archive into a new
path containing spaces, verifies the executable hash, and runs the shared CLI
cases plus counter, inline, promise, weak-collection and uncaught-throw checks.
The extracted binary runs with an empty PATH to check independence from build
tools. Any failed check prevents creation of the final release assets. Failed
work and diagnostics remain under `build/releases/.native-release-*/`.

The source commit must remain clean and unchanged throughout packaging. Do not
run another build or guest suite concurrently: compiler probes emit `build/node`
and native probe executables. This command does not replace the complete native
guest suite or Test262. It records its narrower validation scope in the manifest.

Release builds strip `SCRIPTC_*`, `ZIG_*`, `CC` and `AR` from the environment.
`RIFT_SCRIPTC` still selects the compiler executable for packaging and probes.
Use the pinned patched build. The manifest records its SHA-256 digest.
Linux probes and the CLI use the compiler's `x86_64-linux-gnu.2.34` target through Zig, avoiding
accidental dependencies on the build host's newer glibc. The package gate inspects
ELF symbol versions with `readelf` and rejects requirements newer than 2.34 or
unknown version markers. The manifest records the actual requirements.

## Maintainer workflow

Run **Native release** in GitHub Actions against the intended source revision,
with a new version/tag such as `v0.1.0-preview.1`. Each build job checks that the
version is filename-safe and a valid Git tag before installing dependencies or
running tests. All four jobs build the pinned patched compiler from source,
verify downloaded Zig and LLVM assets, run the Node checks,
and package their native CLI. Only the final draft job has repository write
permission; all build jobs use read-only permissions.

After all four jobs succeed, inspect the draft's archives and validation reports.
The workflow marks it as a prerelease and leaves publication to a maintainer.
The draft job first creates a new tag at the build's exact source commit and
refuses an existing tag. If uploading the draft fails after tag creation, inspect
that tag and the retained artifacts before retrying with a new version. Failed
build jobs do not create a draft. This workflow requires available GitHub Actions
billing/quota.

The local packaging command produces the same asset layout when hosted runners
are unavailable. Publish only packages from the same source commit and retain
their reports and checksums. Avoid presenting a one-platform local build as a
successful four-platform workflow run.
