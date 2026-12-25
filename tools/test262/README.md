# Test262

The [current full report](../../docs/test262.md) and
[JSON summary](../../docs/data/test262-summary.json) describe the 2026-12-25 native
run. Rift passed **94,526 / 103,352 variants (91.46%)**, including skips.
New invocations write local reports. Refresh the documentation separately
after verifying the results.

## Native corpus runner

With the [pinned compiler](../../toolchain/scriptc/README.md) installed:

```sh
# One-time setup beside Rift. Reuse an existing checkout if you have one.
git -c core.autocrlf=false clone --depth 1 https://github.com/tc39/test262.git ../test262
npm run test262

# Focused runs:
npm run test262 -- --filter built-ins/Math --jobs 8
npm run test262 -- --corpus /path/to/test262 --timeout 5000
npm run test262 -- --help

# Optional ICU4X locale suites
npm run setup:icu4x
npm run test262 -- --intl-locale --filter intl402/
```

`--corpus` overrides `RIFT_TEST262_ROOT`, which overrides `../test262`. The runner
records the actual input hashes; it accepts any local corpus revision. The runner
uses `zigDirectory` from the selected compiler installation's `rift-toolchain.json`
(one directory above `bin/`), including installations selected with `RIFT_SCRIPTC`.
Manual installations without a manifest use Zig on PATH. In both cases, the
version must match `toolchain/scriptc/source.json`. A malformed manifest or an
unavailable manifest-selected Zig is an error; repair the installation before retrying.

The command builds one execution driver, checks static-only compilation and zero
dynamic coverage, checks the assertion harness, then runs each variant in a fresh
process and Realm. Workers default to available CPUs capped at eight. The complete
`test/` and `harness/` trees are snapshotted with exact bytes before execution,
including module fixtures and data files. A manifest digest binds the module
inputs to every request and report; transformed root sources and includes are
also stored by content hash.

Ordinary tests run in strict and sloppy modes; flags select other combinations.
Harness includes execute before the test. Parse negatives never execute the body.
A negative test passes only when the reported phase and error type match;
unsupported syntax cannot satisfy a SyntaxError expectation.

Async variants load the corpus's unmodified `doneprintHandle.js` before requested
includes. Each fresh Realm receives a `print` hook for that harness's completion
protocol. After normal test-body evaluation, the driver drains all queued guest
jobs using the same execution budget. A positive async test passes only after
exactly one success signal and a clean drain. Reported failures, duplicate or
missing completion, and uncaught job throws fail; resource stops and unsupported
operations keep their own categories. An empty queue without completion fails
immediately: Rift has no external timer or I/O source that could settle it later.
Parse-negative bodies remain unevaluated and do not require async completion.
Async harness controls run before any selected async variants.

Module variants use the Module parse goal, resolve relative specifiers inside the
frozen corpus, and link before evaluation. Resolution negatives must fail during
instantiation; runtime negatives must fail during evaluation. Static and dynamic
imports share the owning Realm's module cache, including JSON, text and byte
imports. Deferred namespaces share those records with eager imports.
For source-phase imports, the host supplies `$262.AbstractModuleSource`
and a virtual `"<module source>"` module. Static `import source` and dynamic
`import.source()` share its source object within a Realm. Ordinary JavaScript
modules have no such object and cannot satisfy a source-phase request.
The runner checks raw byte reads against the frozen module manifest. A failed read
of a captured file is a harness error, including in negative resolution tests.
The driver drains jobs for module-enabled Script and Module tests. Top-level
await must settle even when the test has no `async` flag; an unresolved graph
with an empty queue fails as `pending-module`. Module controls check successful
linking/top-level await and parse, resolution and runtime failures before tests run.

The host exposes `print`, `$262.createRealm`, `$262.global`, `$262.evalScript`,
`$262.detachArrayBuffer` and a per-Realm `$262.IsHTMLDDA` object. The last is
callable and implements the Annex B exceptions for boolean conversion,
`typeof` and loose equality with null or undefined.
ShadowRealm evaluation and module imports share the caller's execution limits.
The child has its own intrinsics and module cache and inherits the embedding
resolver. Neither `$262` nor `print` is installed in the child. Only primitives
and wrapped callables cross the boundary.

Synchronous print output is captured under the runner's output-byte limit; async
attempts retain the completion protocol described above.
Nested scripts share the execution session and budgets; source/realm registrations
retain error provenance, including sources loaded by imports. The runner
attempts SharedArrayBuffer, Atomics and `CanBlockIsFalse` tests on a single
non-blocking agent. Tests requiring `$262.agent`, `CanBlockIsTrue`,
collection services or other unavailable host features remain explicit skips.
The default profile skips Intl tests.
The host-service scan inspects references and
literal dynamic source, ignoring comments and ordinary strings. Parse-negative test
bodies never execute and do not require host services. `runner-policy.json` lists
known unsupported features;
`--no-feature-skips` attempts them. Unknown features are attempted.

### Optional locale profile

The default driver has no ICU4X dependency and skips `test/intl402/`.
`--intl-locale` installs Rift’s `Intl.Locale` and `Intl.getCanonicalLocales` in
each Test262 Realm. It attempts those two complete API directories under the
usual limits and feature rules. The other Intl suites stay in the report as
skips. A filter selects the report population independently of the profile.

The [ICU4X setup](../../toolchain/icu4x/README.md) must match the current
checkout and platform. Both compilation and coverage use the same verified
binding. Reports identify the profile, ICU4X version, binding hash and
executable hash. Compare runs with matching profiles and selection only.

The [native locale report](../../docs/data/test262-locale-summary.json)
records the run at `ba552e89` on macOS arm64 with ICU4X 2.4.0. Of 6,788
selected Intl variants, the profile attempted 456. It passed 424, reached
the step limit on 26 and failed six tests that depend on `Intl.NumberFormat`
or `Intl.Collator`. The remaining 6,332 were skipped. The full default
profile score is independent of this run.

## Results

Each run writes `build/test262-runs/run-*/` with input hashes, build and coverage
logs, harness checks and a report for every selected variant. Invalid metadata
has an unknown variant count. Failures, skips, unsupported execution, limits,
timeouts, crashes and input/harness errors remain separate. Filtered runs are not
full-suite conformance claims.

The older observation runner bounds `stdout.bin` and `stderr.bin` to one combined
output-byte cap. When capped, these files contain diagnostic prefixes; transport
byte counts and SHA-256 hashes still cover every byte received on both pipes.

Exit 0 means all attempted variants passed; explicit skips may remain. Exit 1
means semantic failures, unsupported execution or resource limits. Exit 2 means
an infrastructure/input failure or interruption.

## Summarize a run

With the run directory in `RUN`, generate the outcome counts, skip reasons,
section and API tables, filter, input hashes and execution settings.

```sh
node tools/test262/aggregate.mjs "$RUN/report.json" > counts.json
node tools/test262/aggregate.mjs "$RUN/report.json" --check counts.json
```

The second command also accepts a published summary for that exact run.
It checks every field derived from the report, including the hash of the raw
report bytes. A mismatch or invalid input exits with code 2. The source and
corpus revisions, machine details and native build evidence require separate
verification. Record them when running the suite.

## Investigate step limits

Use a **trusted local run directory** with its original native driver, build
evidence, selection and frozen sources. The following command reruns only
variants under `intl402/` that reached the step limit in that run.

```sh
node tools/test262/diagnose-steps.mjs "$RUN" --steps 500000 --jobs 2 --filter intl402/ > step-diagnostic.json
```

Omit `--filter` to select every step limit. The diagnostic requires a higher
step budget and keeps the other guards, expected results and feature policy.
Workers default to one and are capped at eight. The tool verifies the build
and executable hash, copies both complete source trees to temporary storage,
checks their hashes and the ordered harness inputs, then runs the harness
controls before replay. A narrow filter still needs space for the full copy.

The separate `step-diagnostic` JSON cannot be used as a conformance report.
Exit 0 means all selected variants passed. Exit 1 means some remain incomplete.
Exit 2 indicates invalid inputs, an empty selection or an infrastructure error.

## Compare two runs

Use the same corpus, filter, locale profile and execution limits for both runs.
Locale-enabled reports must match on ICU4X version and binding hash. For example,
with the two report directories in `BEFORE` and `AFTER`, run

```sh
node tools/test262/compare.mjs "$BEFORE/report.json" "$AFTER/report.json" > comparison.json
```

The JSON lists new passes, lost passes and new skips by file and variant. It
also shows the transition counts for every outcome, any change in feature
policy and whether the selection hash changed. A policy change can alter
planned skips while the test identities and frozen module inputs stay the same.

Exit 1 flags any lost pass or new skip, even when total passes increased.
Exit 2 indicates invalid or incomparable inputs, such as changed source hashes,
module snapshots, limits, variant identities or totals. Exit 0 means the
comparison found no lost pass or new skip. Check the reports themselves for
remaining failures, resource stops and infrastructure errors.

## Runner tests

```sh
npm run build:node
npm run test:test262:runner
```

The broader tooling suite also needs built native drivers and a small pinned
corpus. See [validation](../../docs/usage.md#validation). `prepare-corpus.mjs`
fetches only 33 regression tests and three harness files, not the full corpus.

`test-support/` contains helpers. `test/fixtures/tooling/` contains the fixed
regression inputs, including compressed protocol records. These test planning,
decoding, result classification, parser audits, checkpoint recovery and both-host
execution. Keep their expected results independent of the implementation under test.
