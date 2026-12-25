# JavaScript support and Test262 results

Rift passed **94,526 / 103,352 variants (91.46%)** on 2026-12-25. This full native run
measured revision `48255536` on macOS arm64. The [feature table](architecture.md#supported-features-and-limits)
describes the current source. The results below apply to the measured revision,
host profile and corpus. Older downloadable previews have different capabilities.

## At a glance

All **53,795 discovered files** and **103,352 variants** were selected.
Strict and sloppy modes can produce separate variants. Skips stay in the denominator.
There were no unknown-variant input files. The corpus includes staging and proposal
tests, so the score does not establish conformance to a particular ECMAScript edition.

| Corpus area | Pass / all | Passed / total |
| --- | ---: | ---: |
| annexB | 99.5% | 1,370 / 1,377 |
| built-ins | 96.4% | 45,768 / 47,453 |
| harness | 95.7% | 224 / 234 |
| intl402 | 0.0% | 0 / 6,788 |
| language | 99.7% | 44,596 / 44,709 |
| staging | 92.0% | 2,568 / 2,791 |

| Outcome | Variants | Share of all variants |
| --- | ---: | ---: |
| pass | 94,526 | 91.46% |
| fail | 42 | 0.04% |
| unsupported | 79 | 0.08% |
| skip | 7,226 | 6.99% |
| resource-limit | 1,479 | 1.43% |
| timeout | 0 | 0.00% |
| output-limit | 0 | 0.00% |
| input-error | 0 | 0.00% |
| harness-error | 0 | 0.00% |
| crash | 0 | 0.00% |
| cancelled | 0 | 0.00% |

A pass includes a negative test that produced the required error in the expected
phase. A failure means an attempted test missed its expectation. Unsupported
operations and resource stops have separate outcomes. A skip records an
unexecuted test. The runner exited with code 1. All variants completed with
zero driver crashes and zero harness errors.

The [resource-limit investigation](test262-resource-limits.md) describes an
earlier run. Results obtained with larger budgets are excluded from this score.

## Realms, source-phase imports and weak keys (2026-12-25)

The [comparison with `4ba929dd`](data/test262-realms-summary.json) covers the same 103,352 variants,
source hashes, module inputs and execution limits. The selection hash changed
as newly supported host features became eligible to run.

Passes increased by **628 variants (+0.61 percentage points)**. All 93,898
previous passes still passed. No variants became skips. Of the new passes,
403 had been unsupported, 128 had failed, 95 had been skipped and two had
reached the step limit.

| Test paths or feature | Before | After | Gained | Total |
| --- | ---: | ---: | ---: | ---: |
| Source-phase import feature | 120 | 475 | 355 | 475 |
| ShadowRealm | 0 | 124 | 124 | 124 |
| WeakMap and WeakSet | 404 | 451 | 47 | 451 |
| Number toPrecision and toExponential | 62 | 64 | 2 | 64 |

The source-phase row includes all 253 files tagged `source-phase-imports`.
The other rows cover complete built-in directories. The rows show selected
features and do not sum to the total change.

The host now supplies `$262.IsHTMLDDA`. Of the 84 variants previously skipped
for this feature, 82 passed and both modes of
`staging/sm/expressions/nullish-coalescing.js` reached the step limit.
The 13 other newly attempted variants all passed. Both modes of
`language/expressions/dynamic-import/await-import-evaluation.js` moved from
the step limit to a pass, leaving the total number of resource stops unchanged.

The two Number gains are the strict and non-strict modes of
`toPrecision/exponential.js` from [issue #101](https://github.com/jkup/rift/issues/101).
Rift now rounds explicit precision from the exact binary64 value.

### Remaining failures

Of 42 failing variants, 21 are in `built-ins/Function` and two are in
`language/arguments-object`. They exercise legacy caller access. Three more
cover private fields on non-extensible objects, including a deferred module
namespace. Fifteen are staging tests.

The remaining [Annex B case](https://github.com/tc39/test262/blob/2e58f87d8350ad51224617a041c6e041d52f8444/test/annexB/language/function-code/block-decl-func-skip-arguments.js)
expects the original arguments object after a block declares a function named
`arguments`. Rift and Node 26.10.0 both expose the function after execution
reaches the declaration. [FunctionDeclarationInstantiation](https://tc39.es/ecma262/multipage/ordinary-and-exotic-objects-behaviours.html#sec-functiondeclarationinstantiation)
distinguishes formal parameter names from the bindings created for the call.
The [Rift regressions](../test/sloppy-block-functions.ts) check this distinction.
The pinned test and its failing result remain unchanged.

### Optional ICU4X profile

A [separate native run](data/test262-locale-summary.json) at `ba552e89` used
`--intl-locale --filter intl402/ --jobs 5`. It selected all 6,788 Intl variants
and attempted the two complete locale suites. The other 6,332 remained skips.
The default score above includes all 6,788 as skips.

| Optional suite | Passed | Failed | Step limit | Total |
| --- | ---: | ---: | ---: | ---: |
| Intl.getCanonicalLocales | 56 | 0 | 20 | 76 |
| Intl.Locale | 368 | 6 | 6 | 380 |

The six failures depend on `Intl.Collator` or `Intl.NumberFormat`. The native
build passed the static-only and zero-dynamic gates and all 14 harness controls.
In [separate diagnostics](../tools/test262/README.md#investigate-step-limits),
22 of the 26 limited variants passed at 500,000 steps. At two million steps
all 26 passed, including both modes of `invalid-tags.js` and
`invalid-tag-throws.js`. These replays reused the same driver, inputs and
expectations. The table keeps the original 100,000-step results.

## Time and reproducibility

| Measurement | Wall time |
| --- | ---: |
| Total runner time | 1014.5 seconds |
| Native driver build and coverage | 232.8 seconds |
| Variant execution | 633.3 seconds |

- [Test262 revision 2e58f87d](https://github.com/tc39/test262/commit/2e58f87d8350ad51224617a041c6e041d52f8444) from a clean checkout.
- Apple M1, macOS arm64, Node v26.10.0 and 7 workers.
- `npm run test262 -- --jobs 7 --corpus ../test262` with the default feature policy and no filter.
- Per variant, 100,000 steps, 64 calls, parse depth 128, evaluation depth 256,
  100,000 source units, a 10,000 ms deadline and a 1 MiB output cap.
- The pinned compiler passed static-only compilation and separate zero-dynamic
  coverage. All 24 assertion, async and module harness controls passed.

Other validation ran concurrently. Use these timings only as a record of this run.
The [JSON summary](data/test262-summary.json) records counts, groups, execution
limits, policy, environment and hashes. The raw report is local at
`build/test262-runs/run-82xreR/report.json`.

## Results by API

Pass / all includes skips. A 100% row applies only to this corpus and profile.
A row consisting entirely of skips is untested. Limits combines resource,
wall-time and output limits. Errors combines input and harness errors, crashes
and cancellations. The JSON retains separate categories.

| Area | Pass / all | Pass | Fail | Skip | Unsupported | Limits | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| AbstractModuleSource | 100.0% | 8 | 0 | 0 | 0 | 0 | 0 |
| AggregateError | 100.0% | 50 | 0 | 0 | 0 | 0 | 0 |
| Array | 99.3% | 6,075 | 0 | 0 | 0 | 44 | 0 |
| ArrayBuffer | 99.5% | 440 | 0 | 0 | 0 | 2 | 0 |
| ArrayIteratorPrototype | 100.0% | 46 | 0 | 0 | 0 | 0 | 0 |
| AsyncDisposableStack | 100.0% | 208 | 0 | 0 | 0 | 0 | 0 |
| AsyncFromSyncIteratorPrototype | 100.0% | 76 | 0 | 0 | 0 | 0 | 0 |
| AsyncFunction | 100.0% | 36 | 0 | 0 | 0 | 0 | 0 |
| AsyncGeneratorFunction | 100.0% | 46 | 0 | 0 | 0 | 0 | 0 |
| AsyncGeneratorPrototype | 100.0% | 96 | 0 | 0 | 0 | 0 | 0 |
| AsyncIteratorPrototype | 100.0% | 26 | 0 | 0 | 0 | 0 | 0 |
| Atomics | 69.2% | 538 | 0 | 238 | 2 | 0 | 0 |
| BigInt | 97.4% | 150 | 0 | 0 | 0 | 4 | 0 |
| Boolean | 100.0% | 101 | 0 | 0 | 0 | 0 | 0 |
| DataView | 100.0% | 1,120 | 0 | 0 | 0 | 0 | 0 |
| Date | 100.0% | 1,220 | 0 | 0 | 0 | 0 | 0 |
| decodeURI | 70.9% | 78 | 0 | 0 | 0 | 32 | 0 |
| decodeURIComponent | 71.4% | 80 | 0 | 0 | 0 | 32 | 0 |
| DisposableStack | 100.0% | 186 | 0 | 0 | 0 | 0 | 0 |
| encodeURI | 77.4% | 48 | 0 | 0 | 0 | 14 | 0 |
| encodeURIComponent | 80.6% | 50 | 0 | 0 | 0 | 12 | 0 |
| Error | 100.0% | 186 | 0 | 0 | 0 | 0 | 0 |
| eval | 100.0% | 20 | 0 | 0 | 0 | 0 | 0 |
| FinalizationRegistry | 0.0% | 0 | 0 | 94 | 0 | 0 | 0 |
| Function | 97.4% | 870 | 21 | 0 | 0 | 2 | 0 |
| GeneratorFunction | 100.0% | 46 | 0 | 0 | 0 | 0 | 0 |
| GeneratorPrototype | 100.0% | 122 | 0 | 0 | 0 | 0 | 0 |
| global | 100.0% | 56 | 0 | 0 | 0 | 0 | 0 |
| Infinity | 100.0% | 10 | 0 | 0 | 0 | 0 | 0 |
| isFinite | 100.0% | 30 | 0 | 0 | 0 | 0 | 0 |
| isNaN | 100.0% | 30 | 0 | 0 | 0 | 0 | 0 |
| Iterator | 99.1% | 1,356 | 0 | 0 | 0 | 12 | 0 |
| JSON | 100.0% | 332 | 0 | 0 | 0 | 0 | 0 |
| Map | 99.5% | 403 | 0 | 2 | 0 | 0 | 0 |
| MapIteratorPrototype | 100.0% | 22 | 0 | 0 | 0 | 0 | 0 |
| Math | 99.1% | 648 | 0 | 0 | 0 | 6 | 0 |
| NaN | 100.0% | 10 | 0 | 0 | 0 | 0 | 0 |
| NativeErrors | 100.0% | 188 | 0 | 0 | 0 | 0 | 0 |
| Number | 100.0% | 680 | 0 | 0 | 0 | 0 | 0 |
| Object | 99.9% | 6,794 | 0 | 4 | 0 | 4 | 0 |
| parseFloat | 98.1% | 106 | 0 | 0 | 0 | 2 | 0 |
| parseInt | 94.5% | 104 | 0 | 0 | 0 | 6 | 0 |
| Promise | 100.0% | 1,458 | 0 | 0 | 0 | 0 | 0 |
| Proxy | 100.0% | 607 | 0 | 0 | 0 | 0 | 0 |
| Reflect | 100.0% | 306 | 0 | 0 | 0 | 0 | 0 |
| RegExp | 75.9% | 2,850 | 0 | 0 | 0 | 906 | 0 |
| RegExpStringIteratorPrototype | 100.0% | 34 | 0 | 0 | 0 | 0 | 0 |
| Set | 99.7% | 762 | 0 | 2 | 0 | 0 | 0 |
| SetIteratorPrototype | 100.0% | 22 | 0 | 0 | 0 | 0 | 0 |
| ShadowRealm | 100.0% | 124 | 0 | 0 | 0 | 0 | 0 |
| SharedArrayBuffer | 100.0% | 208 | 0 | 0 | 0 | 0 | 0 |
| String | 99.9% | 2,441 | 0 | 0 | 0 | 2 | 0 |
| StringIteratorPrototype | 100.0% | 14 | 0 | 0 | 0 | 0 | 0 |
| SuppressedError | 100.0% | 44 | 0 | 0 | 0 | 0 | 0 |
| Symbol | 100.0% | 192 | 0 | 0 | 0 | 0 | 0 |
| Temporal | 99.8% | 9,214 | 0 | 0 | 0 | 18 | 0 |
| ThrowTypeError | 100.0% | 28 | 0 | 0 | 0 | 0 | 0 |
| TypedArray | 94.6% | 2,734 | 0 | 0 | 0 | 156 | 0 |
| TypedArrayConstructors | 99.3% | 1,436 | 0 | 0 | 0 | 10 | 0 |
| Uint8Array | 100.0% | 140 | 0 | 0 | 0 | 0 | 0 |
| undefined | 100.0% | 12 | 0 | 0 | 0 | 0 | 0 |
| WeakMap | 100.0% | 281 | 0 | 0 | 0 | 0 | 0 |
| WeakRef | 0.0% | 0 | 0 | 58 | 0 | 0 | 0 |
| WeakSet | 100.0% | 170 | 0 | 0 | 0 | 0 | 0 |

## Results by language area

<details>
<summary>Expand language, Annex B, Intl, harness and staging details (2026-12-25)</summary>

| Area | Pass / all | Pass | Fail | Skip | Unsupported | Limits | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| annexB/built-ins | 98.8% | 476 | 0 | 0 | 0 | 6 | 0 |
| annexB/language | 99.9% | 894 | 1 | 0 | 0 | 0 | 0 |
| harness | 95.7% | 224 | 0 | 8 | 0 | 2 | 0 |
| intl402 | 0.0% | 0 | 0 | 44 | 0 | 0 | 0 |
| intl402/Array | 0.0% | 0 | 0 | 4 | 0 | 0 | 0 |
| intl402/BigInt | 0.0% | 0 | 0 | 22 | 0 | 0 | 0 |
| intl402/Collator | 0.0% | 0 | 0 | 130 | 0 | 0 | 0 |
| intl402/Date | 0.0% | 0 | 0 | 24 | 0 | 0 | 0 |
| intl402/DateTimeFormat | 0.0% | 0 | 0 | 492 | 0 | 0 | 0 |
| intl402/DisplayNames | 0.0% | 0 | 0 | 114 | 0 | 0 | 0 |
| intl402/DurationFormat | 0.0% | 0 | 0 | 220 | 0 | 0 | 0 |
| intl402/FallbackSymbol | 0.0% | 0 | 0 | 4 | 0 | 0 | 0 |
| intl402/Intl | 0.0% | 0 | 0 | 132 | 0 | 0 | 0 |
| intl402/ListFormat | 0.0% | 0 | 0 | 162 | 0 | 0 | 0 |
| intl402/Locale | 0.0% | 0 | 0 | 380 | 0 | 0 | 0 |
| intl402/Number | 0.0% | 0 | 0 | 14 | 0 | 0 | 0 |
| intl402/NumberFormat | 0.0% | 0 | 0 | 502 | 0 | 0 | 0 |
| intl402/PluralRules | 0.0% | 0 | 0 | 106 | 0 | 0 | 0 |
| intl402/RelativeTimeFormat | 0.0% | 0 | 0 | 160 | 0 | 0 | 0 |
| intl402/Segmenter | 0.0% | 0 | 0 | 158 | 0 | 0 | 0 |
| intl402/String | 0.0% | 0 | 0 | 38 | 0 | 0 | 0 |
| intl402/Temporal | 0.0% | 0 | 0 | 4,080 | 0 | 0 | 0 |
| intl402/TypedArray | 0.0% | 0 | 0 | 2 | 0 | 0 | 0 |
| arguments-object | 99.6% | 458 | 2 | 0 | 0 | 0 | 0 |
| asi | 100.0% | 204 | 0 | 0 | 0 | 0 | 0 |
| block-scope | 100.0% | 287 | 0 | 0 | 0 | 0 | 0 |
| comments | 95.1% | 77 | 0 | 0 | 0 | 4 | 0 |
| computed-property-names | 100.0% | 96 | 0 | 0 | 0 | 0 | 0 |
| destructuring | 100.0% | 37 | 0 | 0 | 0 | 0 | 0 |
| directive-prologue | 100.0% | 62 | 0 | 0 | 0 | 0 | 0 |
| eval-code | 100.0% | 454 | 0 | 0 | 0 | 0 | 0 |
| export | 100.0% | 3 | 0 | 0 | 0 | 0 | 0 |
| expressions | 0.0% | 0 | 0 | 0 | 0 | 1 | 0 |
| expressions/addition | 100.0% | 95 | 0 | 0 | 0 | 0 | 0 |
| expressions/array | 100.0% | 104 | 0 | 0 | 0 | 0 | 0 |
| expressions/arrow-function | 100.0% | 643 | 0 | 0 | 0 | 0 | 0 |
| expressions/assignment | 100.0% | 850 | 0 | 0 | 0 | 0 | 0 |
| expressions/assignmenttargettype | 100.0% | 627 | 0 | 0 | 0 | 0 | 0 |
| expressions/async-arrow-function | 100.0% | 110 | 0 | 0 | 0 | 0 | 0 |
| expressions/async-function | 100.0% | 161 | 0 | 0 | 0 | 0 | 0 |
| expressions/async-generator | 100.0% | 1,212 | 0 | 0 | 0 | 0 | 0 |
| expressions/await | 100.0% | 44 | 0 | 0 | 0 | 0 | 0 |
| expressions/bitwise-and | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/bitwise-not | 100.0% | 32 | 0 | 0 | 0 | 0 | 0 |
| expressions/bitwise-or | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/bitwise-xor | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/call | 96.5% | 165 | 0 | 0 | 0 | 6 | 0 |
| expressions/class | 99.8% | 8,110 | 0 | 2 | 15 | 0 | 0 |
| expressions/coalesce | 95.7% | 44 | 0 | 0 | 0 | 2 | 0 |
| expressions/comma | 90.9% | 10 | 0 | 0 | 0 | 1 | 0 |
| expressions/compound-assignment | 100.0% | 788 | 0 | 0 | 0 | 0 | 0 |
| expressions/concatenation | 100.0% | 10 | 0 | 0 | 0 | 0 | 0 |
| expressions/conditional | 95.2% | 40 | 0 | 0 | 0 | 2 | 0 |
| expressions/delete | 100.0% | 103 | 0 | 0 | 0 | 0 | 0 |
| expressions/division | 97.8% | 87 | 0 | 0 | 0 | 2 | 0 |
| expressions/does-not-equals | 100.0% | 75 | 0 | 0 | 0 | 0 | 0 |
| expressions/dynamic-import | 100.0% | 1,900 | 0 | 0 | 0 | 0 | 0 |
| expressions/equals | 100.0% | 93 | 0 | 0 | 0 | 0 | 0 |
| expressions/exponentiation | 100.0% | 88 | 0 | 0 | 0 | 0 | 0 |
| expressions/function | 100.0% | 484 | 0 | 0 | 0 | 0 | 0 |
| expressions/generators | 100.0% | 546 | 0 | 0 | 0 | 0 | 0 |
| expressions/greater-than | 100.0% | 97 | 0 | 0 | 0 | 0 | 0 |
| expressions/greater-than-or-equal | 100.0% | 85 | 0 | 0 | 0 | 0 | 0 |
| expressions/grouping | 100.0% | 16 | 0 | 0 | 0 | 0 | 0 |
| expressions/import.meta | 100.0% | 27 | 0 | 0 | 0 | 0 | 0 |
| expressions/in | 100.0% | 69 | 0 | 0 | 0 | 0 | 0 |
| expressions/instanceof | 100.0% | 85 | 0 | 0 | 0 | 0 | 0 |
| expressions/left-shift | 100.0% | 89 | 0 | 0 | 0 | 0 | 0 |
| expressions/less-than | 100.0% | 89 | 0 | 0 | 0 | 0 | 0 |
| expressions/less-than-or-equal | 100.0% | 93 | 0 | 0 | 0 | 0 | 0 |
| expressions/logical-and | 97.1% | 33 | 0 | 0 | 0 | 1 | 0 |
| expressions/logical-assignment | 100.0% | 138 | 0 | 0 | 0 | 0 | 0 |
| expressions/logical-not | 100.0% | 38 | 0 | 0 | 0 | 0 | 0 |
| expressions/logical-or | 97.1% | 33 | 0 | 0 | 0 | 1 | 0 |
| expressions/member-expression | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |
| expressions/modulus | 97.5% | 77 | 0 | 0 | 0 | 2 | 0 |
| expressions/multiplication | 97.5% | 77 | 0 | 0 | 0 | 2 | 0 |
| expressions/new | 100.0% | 118 | 0 | 0 | 0 | 0 | 0 |
| expressions/new.target | 100.0% | 28 | 0 | 0 | 0 | 0 | 0 |
| expressions/object | 100.0% | 2,252 | 0 | 0 | 0 | 0 | 0 |
| expressions/optional-chaining | 100.0% | 76 | 0 | 0 | 0 | 0 | 0 |
| expressions/postfix-decrement | 100.0% | 65 | 0 | 0 | 0 | 0 | 0 |
| expressions/postfix-increment | 100.0% | 66 | 0 | 0 | 0 | 0 | 0 |
| expressions/prefix-decrement | 100.0% | 58 | 0 | 0 | 0 | 0 | 0 |
| expressions/prefix-increment | 100.0% | 57 | 0 | 0 | 0 | 0 | 0 |
| expressions/property-accessors | 100.0% | 42 | 0 | 0 | 0 | 0 | 0 |
| expressions/relational | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |
| expressions/right-shift | 100.0% | 73 | 0 | 0 | 0 | 0 | 0 |
| expressions/strict-does-not-equals | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/strict-equals | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/subtraction | 100.0% | 75 | 0 | 0 | 0 | 0 | 0 |
| expressions/super | 100.0% | 184 | 0 | 0 | 0 | 0 | 0 |
| expressions/tagged-template | 95.8% | 46 | 0 | 0 | 0 | 2 | 0 |
| expressions/template-literal | 100.0% | 114 | 0 | 0 | 0 | 0 | 0 |
| expressions/this | 100.0% | 11 | 0 | 0 | 0 | 0 | 0 |
| expressions/typeof | 100.0% | 32 | 0 | 0 | 0 | 0 | 0 |
| expressions/unary-minus | 100.0% | 28 | 0 | 0 | 0 | 0 | 0 |
| expressions/unary-plus | 100.0% | 34 | 0 | 0 | 0 | 0 | 0 |
| expressions/unsigned-right-shift | 100.0% | 89 | 0 | 0 | 0 | 0 | 0 |
| expressions/void | 100.0% | 18 | 0 | 0 | 0 | 0 | 0 |
| expressions/yield | 100.0% | 123 | 0 | 0 | 0 | 0 | 0 |
| function-code | 100.0% | 281 | 0 | 0 | 0 | 0 | 0 |
| future-reserved-words | 100.0% | 85 | 0 | 0 | 0 | 0 | 0 |
| global-code | 100.0% | 75 | 0 | 0 | 0 | 0 | 0 |
| identifier-resolution | 100.0% | 22 | 0 | 0 | 0 | 0 | 0 |
| identifiers | 98.1% | 525 | 0 | 0 | 0 | 10 | 0 |
| import | 99.3% | 134 | 1 | 0 | 0 | 0 | 0 |
| keywords | 100.0% | 50 | 0 | 0 | 0 | 0 | 0 |
| line-terminators | 100.0% | 82 | 0 | 0 | 0 | 0 | 0 |
| literals | 99.2% | 1,033 | 0 | 0 | 0 | 8 | 0 |
| module-code | 100.0% | 602 | 0 | 0 | 0 | 0 | 0 |
| punctuators | 100.0% | 22 | 0 | 0 | 0 | 0 | 0 |
| reserved-words | 100.0% | 53 | 0 | 0 | 0 | 0 | 0 |
| rest-parameters | 100.0% | 22 | 0 | 0 | 0 | 0 | 0 |
| source-text | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |
| statementList | 100.0% | 160 | 0 | 0 | 0 | 0 | 0 |
| statements/async-function | 100.0% | 133 | 0 | 0 | 0 | 0 | 0 |
| statements/async-generator | 100.0% | 590 | 0 | 0 | 0 | 0 | 0 |
| statements/await-using | 100.0% | 188 | 0 | 0 | 0 | 0 | 0 |
| statements/block | 95.0% | 38 | 0 | 0 | 0 | 2 | 0 |
| statements/break | 100.0% | 40 | 0 | 0 | 0 | 0 | 0 |
| statements/class | 99.7% | 8,739 | 2 | 2 | 23 | 0 | 0 |
| statements/const | 100.0% | 271 | 0 | 0 | 0 | 0 | 0 |
| statements/continue | 100.0% | 48 | 0 | 0 | 0 | 0 | 0 |
| statements/debugger | 100.0% | 4 | 0 | 0 | 0 | 0 | 0 |
| statements/do-while | 98.6% | 69 | 0 | 0 | 0 | 1 | 0 |
| statements/empty | 100.0% | 4 | 0 | 0 | 0 | 0 | 0 |
| statements/expression | 100.0% | 6 | 0 | 0 | 0 | 0 | 0 |
| statements/for | 99.5% | 754 | 0 | 0 | 0 | 4 | 0 |
| statements/for-await-of | 100.0% | 2,431 | 0 | 0 | 0 | 0 | 0 |
| statements/for-in | 100.0% | 206 | 0 | 0 | 0 | 0 | 0 |
| statements/for-of | 99.7% | 1,438 | 0 | 0 | 0 | 4 | 0 |
| statements/function | 100.0% | 783 | 0 | 0 | 0 | 0 | 0 |
| statements/generators | 100.0% | 510 | 0 | 0 | 0 | 0 | 0 |
| statements/if | 98.4% | 123 | 0 | 0 | 0 | 2 | 0 |
| statements/labeled | 97.3% | 36 | 0 | 0 | 0 | 1 | 0 |
| statements/let | 100.0% | 287 | 0 | 0 | 0 | 0 | 0 |
| statements/return | 96.8% | 30 | 0 | 0 | 0 | 1 | 0 |
| statements/switch | 98.6% | 213 | 0 | 0 | 0 | 3 | 0 |
| statements/throw | 100.0% | 28 | 0 | 0 | 0 | 0 | 0 |
| statements/try | 99.2% | 385 | 0 | 0 | 0 | 3 | 0 |
| statements/using | 100.0% | 154 | 0 | 0 | 0 | 0 | 0 |
| statements/variable | 100.0% | 309 | 0 | 0 | 0 | 0 | 0 |
| statements/while | 98.6% | 71 | 0 | 0 | 0 | 1 | 0 |
| statements/with | 100.0% | 182 | 0 | 0 | 0 | 0 | 0 |
| types | 100.0% | 211 | 0 | 0 | 0 | 0 | 0 |
| white-space | 100.0% | 134 | 0 | 0 | 0 | 0 | 0 |
| staging | 100.0% | 8 | 0 | 0 | 0 | 0 | 0 |
| staging/built-ins | 100.0% | 16 | 0 | 0 | 0 | 0 | 0 |
| staging/decorators | 71.4% | 10 | 0 | 0 | 4 | 0 | 0 |
| staging/explicit-resource-management | 100.0% | 105 | 0 | 0 | 0 | 0 | 0 |
| staging/set-methods | 100.0% | 6 | 0 | 0 | 0 | 0 | 0 |
| staging/sm | 91.7% | 2,412 | 15 | 28 | 35 | 141 | 0 |
| staging/source-phase-imports | 100.0% | 4 | 0 | 0 | 0 | 0 | 0 |
| staging/Temporal | 100.0% | 4 | 0 | 0 | 0 | 0 | 0 |
| staging/top-level-await | 100.0% | 1 | 0 | 0 | 0 | 0 | 0 |
| staging/Uint8Array | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |

</details>

## Why tests were skipped

The runner supports async completion and the Realm and buffer services
described in the [runner guide](../tools/test262/README.md). The table reports
the first recorded reason for each skip.

| Recorded reason | Variants |
| --- | ---: |
| profile:test262-host-services | 260 |
| profile:CanBlockIsTrue | 14 |
| feature:FinalizationRegistry: finalization host jobs are not implemented | 96 |
| feature:WeakRef: weak-reference host jobs are not implemented | 68 |
| profile:Intl | 6,788 |

## Refreshing the snapshot

Run the full command from the [runner guide](../tools/test262/README.md), recording
the clean corpus and tested source revisions. Use the
[report aggregator](../tools/test262/README.md#summarize-a-run) to derive
every area, outcome and skip count. Update the headline, this page and
`docs/data/test262-summary.json` together. Preserve every outcome and denominator.
Keep historical comparisons dated and distinguish source results from release binaries.
Run `node --test tools/test262/summary.test.mjs` to check the published headlines,
outcomes, skips and area tables against the JSON.

## Historical implementation comparisons

### Shared memory, immutable buffers and imports (2026-12-25)

The [run at `4ba929dd`](data/test262-summary-4ba929dd.json) attempted SharedArrayBuffer, Atomics and `CanBlockIsFalse`
tests. Rift provides a single non-blocking agent. Tests that require additional
agents or blocking still have explicit skips. The module host now supports
byte imports and deferred evaluation.

Passes rose from **92,457 to 93,898** on the same Mac, a net gain of
**1,441 variants (+1.39 percentage points)**. Of the 1,453 new passes, two
had timed out on the baseline. Both passed a separate baseline rerun under
the original deadline. Excluding those two transitions gives a net gain of
1,439. Twelve previous passes reached resource limits. No new skips appeared.

The baseline at `f67fc3e1` contains the original engine from `74505b71` and
the runner fix needed to record a verified native build. Both runs used the
same variant identities, source hashes, frozen module inputs and execution
limits. The skip policy changed, so their selection hashes differ. The
[comparison data](data/test262-buffer-module-summary.json) records the
transitions and separate diagnostic results.

| Test paths | Before | After | Gained | Total |
| --- | ---: | ---: | ---: | ---: |
| Array | 6,075 | 6,075 | 0 | 6,119 |
| ArrayBuffer, DataView, TypedArray, TypedArrayConstructors and Uint8Array | 5,566 | 5,870 | 304 | 6,038 |
| SharedArrayBuffer and Atomics | 0 | 746 | 746 | 986 |
| Byte imports | 0 | 5 | 5 | 5 |
| Deferred imports | 11 | 385 | 374 | 386 |

These are subsets of the full run. The built-in rows include all tests under
the named directories. Import rows use paths containing `import-bytes` or
`import-defer`, including dynamic imports.

The two unsupported Atomics variants require a finite wait timeout. The
remaining deferred-import failure checks private-field initialization on a
non-extensible object. The measured run predates subsequent fixes to failure
locations, duplicate module resolution, missing byte snapshots and decimal
rounding. The two Number failures are still counted in this run.

The Test262 typed-array helper detects `transferToImmutable` and adds a ninth
constructor argument factory. This expands the work inside existing variants.
Four of the twelve lost passes occurred in the built-in tests.
They are the strict modes of `filter/callbackfn-called-before-ctor.js` and
`filter/callbackfn-called-before-species.js`, and both modes of
`OwnPropertyKeys/integer-indexes.js`. The two non-strict filter variants
already reached that limit on the original engine.

The other eight were both modes of four staging tests under
`staging/sm/TypedArray`. Their helper adds shared-memory constructors when
SharedArrayBuffer is available. At 200,000 steps, all six affected built-in
variants and both modes of `from_errors.js`, `indexOf-and-lastIndexOf.js` and
`slice.js` passed. Both modes of `from_iterable.js` passed at 500,000 steps.
These diagnostics reused the native driver, frozen inputs, expected results
and other limits. All 24 controls passed before each probe. The published
score keeps the original 100,000-step outcomes.

### Async arrays, joint iterators and additional built-ins (2026-12-06)

The [December 6 run](data/test262-summary-2026-12-06.json) adds **664 passing variants (+0.64 percentage points)** over
revision `9535b845`, with **zero pass regressions**. All variant identities, source
hashes, input snapshots, execution limits and feature policy match. See the
[comparison data](data/test262-api-summary.json).

| Implemented unit | Newly passing variants |
| --- | ---: |
| Array.fromAsync | 186 |
| Iterator.concat, zip and zipKeyed | 216 |
| Promise.allKeyed and allSettledKeyed | 174 |
| Error.prototype.stack | 68 |
| Math.sumPrecise | 20 |

Twelve joint-iterator variants now reach resource guards instead of failing. All
twelve pass in separate larger-budget diagnostics; those passes are excluded from
this score. The [resource audit](test262-resource-limits.md) records the evidence.
Error stack strings capture the guest creation site; full call chains and async
ancestry remain outside the implementation's scope.

The fresh native driver passed static-only compilation, separate zero-dynamic
coverage and all 24 assertion, async and module harness controls. The full Node
guest suite initially passed **1,056/1,060 cases with no skips**. Its four
failures were stale Array constructor and Error prototype inventories; after adding the new
properties to the explicit assertions, all four affected cases passed focused
Node/native reruns. The full Node suite was not repeated after those test-only
corrections. Each new API also has a passing focused Node/native driver. Guest Intl
and non-ISO Temporal integration remain unfinished; all 6,788 intl402 variants
remain explicitly skipped. The subsequent inventory correction changes tests only;
the semantic source is identical to the measured revision.

### Script, RegExp and module integration (2026-12-06)

The full run adds **7,581 passing variants (+7.34 percentage points)** over the
December 5 baseline, with **zero pass regressions**. Variant identities, source
hashes, execution limits and feature policy match. Module execution is now enabled;
718 previously skipped variants pass, 105 are unsupported, nine fail and 11 remain
skipped for other host requirements. See the [comparison data](data/test262-subsystems-summary.json).

The fresh native driver passed static-only compilation, separate zero-dynamic
coverage and all 24 assertion, async and module harness controls. This run does not
include a fresh full Node guest-suite measurement. ICU4X bridge work is committed,
but guest Intl and non-ISO Temporal integration remain unfinished; all 6,788
intl402 variants remain explicitly skipped.

### Parser early errors (2026-12-05)

Complete-source preparation now certifies escaped and contextual identifier references,
reserved labels, invalid class constructors and element names, class accessor parameter
counts, strict call-expression assignment/update targets, and invalid for-in/of targets.
These rejection-only audits preserve scope checks and unsupported-grammar vetoes;
parse-negative bodies never execute. Sloppy call-target runtime behavior remains unsupported.

| Outcome | Before | After |
| --- | ---: | ---: |
| pass | 83,484 | 84,214 |
| fail | 1,401 | 1,401 |
| unsupported | 7,908 | 7,178 |
| skip | 9,133 | 9,133 |
| resource-limit | 1,426 | 1,426 |
| harness-error | 0 | 0 |
| crash | 0 | 0 |
| Total | 103,352 | 103,352 |

This adds **730 passes (+0.71 percentage points)**,
with **0 pass regressions**. Variant identities, source hashes, limits and feature policy
match the December 4 baseline. See the [comparison data](data/test262-parser-summary.json)
and [issue #115](https://github.com/jkup/rift/issues/115).

Focused native selections improved reserved words from 28/53 to 52/53, class statements
from 7,801/8,770 to 7,941/8,770, and assignmenttargettype from 575/668 to 591/668.
These subsets overlap and must not be added to the full-run gain.

Formatting, lint, nine readability checks, typecheck, 46 runner checks, 35 Node Test262
runner checks, 26 native runner checks, 16 protocol checks and all 1,016 Node guest
cases passed, with no skips. The assignment integration passed all ten compiler probes. Fresh targeted native
drivers cover identifier references, class errors and call targets, with static-only builds
and separate zero-dynamic coverage. The full native guest suite was not rebuilt.

The frozen codec source-closure test still has its previously reproduced baseline failure;
its expected assertions were preserved. This is a parser milestone, not completion of
all items in BIG-WINS.md.


### Binding identifiers, declaration conflicts and Proxy (2026-12-04)

Script preparation now certifies restricted binding identifiers and lexical declaration
conflicts after parsing the complete source. The checks preserve strict/sloppy scope
rules, valid shadowing and Annex B exclusions. Unrecognized grammar and resource
stops remain separate outcomes, and parse-negative bodies never execute. Public
non-certifying declaration audits retain their existing contract.

Proxy and Proxy.revocable implement all essential traps, including callable and
constructible targets, receiver forwarding, revocation and target invariants. Semantic
metadata operations propagate guest completions through Reflect, Object operations,
prototype lookup, enumeration, array operations and JSON. Recursive forwarding uses
the session's existing evaluation-depth budget. Cross-realm constructors follow the
target's function realm without running Proxy traps in a different caller realm.

| Outcome | Before | After |
| --- | ---: | ---: |
| pass | 80,849 | 83,484 |
| fail | 2,903 | 1,401 |
| unsupported | 9,063 | 7,908 |
| skip | 9,133 | 9,133 |
| resource-limit | 1,404 | 1,426 |
| harness-error | 0 | 0 |
| crash | 0 | 0 |
| Total | 103,352 | 103,352 |

This adds **2,635 passes (+2.55 percentage points)**,
with **0 pass regressions**. Variant identities, source hashes,
limits and feature policy match. Transformed inputs match for all 94,219
variants attempted by both runs. See the [comparison data](data/test262-bindings-proxy-summary.json)
and [issue #114](https://github.com/jkup/rift/issues/114).

The direct Proxy group passes **597 / 607** variants, with
9 unsupported parser cases and 1 skip.
Previously blocked binding-identifier variants gained 760
passes; the previously uncertified declaration-conflict selection gained
338. These subsets overlap with the overall result. A further 22 previously failing
variants now stop at the unchanged step limit; they are not counted as passes.

Validation passed formatting, lint, nine readability checks, typecheck, 46 runner checks,
all ten compiler probes, 34 Node Test262 runner checks, 25 native runner checks,
and 29 historical protocol/producer checks. The full Node guest run passed 1,007 of
1,013 cases; adding Proxy to the exact global inventory expectation made all six
affected cases pass on recheck, with no skips. Native
builds passed static-only compilation and separate zero-dynamic coverage. Structural
allowances decreased from 160 to 157; none increased. The full native guest-driver
suite was not rebuilt; native validation used the runner, compiler probes and corpus.

An additional frozen codec source-closure check still fails. The same failure was
reproduced on the untouched starting revision, before these changes; its historical
expected assertions were preserved. The broader frozen observation-integration
mismatch documented below was not rerun.


### Earlier December 4: host services and parser update

The Test262 host now provides `$262.createRealm()`, `global`, `evalScript` and
`detachArrayBuffer`. Created realms have separate globals and intrinsics; nested
scripts share the calling session's execution limits and job queue. Realm creation
charges 1,000 steps for intrinsic allocation, and dynamic source parsing consumes
the existing source and step budgets. Guest eval and Function records retain their
source ancestry, so errors can be reported without an unregistered-source driver fault.
The historical observation protocol remains closed; the Test262 route validates
additional source and realm registrations.

The runner inspects host-service references instead of matching comments, ordinary
strings and regex literals. It also inspects literal source supplied to standard
dynamic-source entry points. Parse-negative test bodies do not require host services
because they are never executed. Agents, garbage-collection services and unsupported
host features retain explicit skips.

Invalid assignment and update targets now receive a parse-phase SyntaxError when the entire
source can be parsed and its scope checks completed. Nearby valid assignments remain
executable. Unsupported grammar and call targets requiring separate strict/sloppy
compatibility handling keep their unsupported result.

| Outcome | December 3 | December 4 |
| --- | ---: | ---: |
| pass | 79,218 | 80,849 |
| fail | 2,756 | 2,903 |
| unsupported | 9,241 | 9,063 |
| skip | 10,734 | 9,133 |
| resource-limit | 1,384 | 1,404 |
| harness-error | 0 | 0 |
| crash | 19 | 0 |
| Total | 103,352 | 103,352 |

This adds **1,631 passes (+1.58 percentage points)**,
with **0 pass regressions**. Variant identities and test source hashes
match throughout. Transformed inputs match for all 92,618 variants
attempted by both runs; 1,601 formerly skipped variants are now attempted.
See the [comparison data](data/test262-host-parser-summary.json) and [issue #113](https://github.com/jkup/rift/issues/113).

The failure increase consists of 145 formerly skipped variants and two formerly
crashing variants. Of the other former crashes, one now passes, fourteen report
unsupported execution and two report resource limits. No previous pass changed outcome.

The previously host-skipped selection now has 1,004 passes out of 1,639.
The assignment-target selection (including Annex B) rose from 17 to 571
passes out of 634. These focused counts overlap with the full result and must not be
added independently. Remaining host-selection failures include unimplemented Proxy,
immutable buffers and AsyncDisposableStack, plus other semantic gaps.

Validation passed formatting, lint, nine readability checks, typecheck, 46 runner checks,
all ten compiler probes, all 1,013 Node guest cases with no skips, 30 Node Test262 runner
checks, 21 native runner checks, and 29 historical protocol/producer checks. Native
builds passed static-only compilation and separate zero-dynamic coverage. Structural
allowances were reduced, never increased. The full native guest-driver suite was not
rebuilt; native coverage used the focused driver, compiler probes and complete corpus.
The broader frozen observation-integration mismatch documented below was not rerun.



The dated comparisons below explain earlier changes. Their before/after counts
and validation scope belong to those revisions; the headline and tables above
are the latest full measurement. The original November 22 tables are in the
[dated archive](test262-2026-11-22.md).

<details>
<summary>Expand the binary API and async implementation comparisons</summary>

## Binary API update (2026-12-03)

ArrayBuffer, DataView and all twelve typed-array constructors are implemented,
including Float16 and BigInt element types. Views share guest-owned storage;
resizing and transfer/detachment update their bounds. Typed arrays implement
integer-indexed properties, factories, iteration, callbacks, species, overlapping
copies, stable numeric sorting and copying methods. Uint8Array also supports
base64 and hex encoding. Allocation, enumeration and bulk work remain bounded by
the execution budget.

The full native comparison used baseline `14e9b335` (the same runtime present at
`73419261`) and implementation `165a5483`, with clean Test262 revision
`2e58f87d8350ad51224617a041c6e041d52f8444`, eight workers and unchanged default
limits and policy. All variant identities, source hashes and transformed
harness/test input hashes match.

| Outcome | Before | After |
| --- | ---: | ---: |
| Pass | 73,812 | 79,218 |
| Skip | 10,734 | 10,734 |
| Unsupported | 9,241 | 9,241 |
| Fail | 4,519 | 2,756 |
| Resource limit | 1,180 | 1,384 |
| Harness error | 3,847 | 0 |
| Crash | 19 | 19 |
| Total | 103,352 | 103,352 |

Passing coverage increased from **71.42% to 76.65%**, gaining **5,406 variants
and 5.23 percentage points**, with **no pass regressions**. Of the former harness
errors, 3,607 now pass, 188 hit a resource limit and 52 fail in the test body.
Another 1,799 formerly failing variants now pass and 16 hit a resource limit.
Both full reports retain exit code 2 because the same 19 existing driver crashes
remain. Neither run had timeouts, output limits, input errors, cancellations or
unknown-variant files. Skips remain in every denominator.

The five focused native family comparisons agree with the full run:

| Family | Total | Pass before | Pass after | Fail after | Limit after | Skip |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| ArrayBuffer | 442 | 0 | 348 | 38 | 0 | 56 |
| DataView | 1,120 | 0 | 862 | 22 | 0 | 236 |
| TypedArray | 2,890 | 0 | 2,448 | 26 | 136 | 280 |
| TypedArrayConstructors | 1,446 | 0 | 1,170 | 16 | 6 | 254 |
| Uint8Array | 140 | 0 | 128 | 4 | 0 | 8 |
| Total | 6,038 | 0 | 4,956 | 106 | 142 | 834 |

All 106 remaining family failures require the separate immutable-ArrayBuffer
proposal (84) or Proxy (22). The 142 limits are step-budget stops, including
expanded constructor/input matrices in the harness. Separate diagnostics at one
million steps passed 138; the remaining four passed at ten million steps.
These diagnostic passes are **not** included in the official totals, which retain
the original 100,000-step limit. SharedArrayBuffer, Atomics and Test262 host services
remain outside this item, with their existing skip policy.

Validation passed formatting, lint, nine readability tests, typecheck, 46 runner
tests, all ten compiler probes, all **1,013 Node guest cases with no skips**, and
24 Test262 runner checks under each of Node and native. The binary drivers and
array-sort regression driver passed expected-result checks in both lanes. Native
builds passed static-only compilation and the separate zero-dynamic coverage gate.
Thirty thousand seeded Node comparisons also checked base64 partial writes and
input-consumption counts. No structural allowance increased; two old exceptions
were removed. The full native guest-driver suite was not rebuilt; native coverage
used the focused drivers, compiler probes and complete Test262 corpus. The frozen
observation-integration mismatch documented below remains a pre-existing limitation.

The [comparison summary](data/test262-binary-summary.json) records counts,
revisions, compiler pin, report/binary hashes and validation scope. Full runs reused
the coverage-checked native driver from the focused run. Reproduce with
`npm run test262` against the corpus revision above; select a family with
`--filter built-ins/ArrayBuffer/` or the corresponding family name.

## Async completion update (2026-12-02)

Async completion is now supported by the native corpus runner. The focused
`language/statements/for-await-of` comparison used the same clean corpus revision
`2e58f87d8350ad51224617a041c6e041d52f8444`, default execution limits and eight workers
before and after the change:

| Outcome | Before | After |
| --- | ---: | ---: |
| Pass | 4 | 2,255 |
| Unsupported | 32 | 32 |
| Skip | 2,397 | 146 |
| Total | 2,433 | 2,433 |

All 2,251 newly attempted async variants in this selection passed. Two additional
async variants still require `IsHTMLDDA`; 144 other variants retain the existing
host-service scan skip. The driver loads Test262's completion harness, requires
one success signal, and drains guest jobs before accepting a positive async test.
Failures, duplicates, missing completion and job stops cannot become passes.

The full comparison used baseline `aa85f488` and implementation `14e9b335`:

| Outcome | Before | After |
| --- | ---: | ---: |
| Pass | 64,609 | 73,812 |
| Skip | 21,413 | 10,734 |
| Unsupported | 8,180 | 9,241 |
| Fail | 4,104 | 4,519 |
| Resource limit | 1,180 | 1,180 |
| Harness error | 3,847 | 3,847 |
| Crash | 19 | 19 |
| Total | 103,352 | 103,352 |

Passing coverage increased from **62.51% to 71.42%**, a gain of **9,203 variants
and 8.90 percentage points**. There were no pass regressions and no status changes
among non-async variants. All test source hashes match between runs; non-async
harness inputs also match. Both full reports retain exit code 2 because of the
existing harness errors and driver crashes. Neither run had input errors,
timeouts, output limits, cancellations or unknown-variant files.

Of the 10,815 formerly async-skipped variants, 9,203 now pass, 415 fail, 1,061
report unsupported syntax or execution, and 136 remain explicitly skipped.
Remaining gaps include `Array.fromAsync`, `AsyncDisposableStack`, async parameter
and eval behavior, dynamic import, and `await using`. Forty-four failures are
duplicate completions: for example, an eval test reaches both success handlers
when the expected rejection does not occur. Rejecting the duplicate prevents
an incorrect pass. Remaining skips require shared memory, Atomics, `IsHTMLDDA`
or other Test262 host services.

The [comparison summary](data/test262-async-summary.json) records exact counts,
remaining categories, source revisions, compiler pin and binary/report hashes.
Full runs reused the coverage-checked native binaries from the focused runs,
with baseline input planning from `aa85f488` and the same execution transport,
limits and feature policy. To reproduce from either revision, run
`npm run test262` against the corpus revision above. Skips remain in the denominator.

Validation passed formatting, lint, readability, typecheck, 46 runner checks,
all ten compiler probes, all 1,010 Node guest cases, and all 24 Test262 runner
checks under both Node and the fresh native driver. The driver passed static-only
compilation and separate zero-dynamic coverage. Result-decoder, producer,
preflight and envelope checks also passed. The full native guest-driver suite
was not rebuilt; native validation used the async driver, the control driver,
compiler probes and the full Test262 corpus.

The broader observation integration suite still fails its frozen `S03-tail`
expectation in all four Node/native and alpha/beta combinations: it expects
`unsupported-syntax`, while the parser returns a parse-phase `SyntaxError` for
`return 1; class C {}` (and the beta equivalent). The saved pre-change native
binary reproduces this result. The frozen assertion was preserved.

</details>
