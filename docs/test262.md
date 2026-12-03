# JavaScript support: current Test262 results

**79,218 / 103,352 variants passed (76.65%) on 2026-12-03.**
This is the latest full local measurement of Rift source revision [`8851071a`](https://github.com/jkup/rift/commit/8851071a0bc6e178fbb6988456786fc9cf328a0b), using the Windows x64 native driver.
It does not establish complete ECMAScript support, a Node-lane conformance score,
or the capabilities of older downloadable previews. The [feature table](architecture.md#supported-features-and-limits)
describes implemented functionality and its limits. The current result tables use
this December 3 run; comparisons label their earlier baselines explicitly.

## At a glance

All **53,795 discovered files** and **103,352 variants** were selected.
Strict and sloppy modes can produce separate variants. Skips stay in the denominator;
there are **zero unknown-variant input files**. The corpus includes staging and
proposal tests, so this percentage is not a stable score for an ECMAScript edition.

| Corpus area | Pass / all | Passed / total |
| --- | ---: | ---: |
| annexB | 89.8% | 1,236 / 1,377 |
| built-ins | 87.1% | 41,330 / 47,453 |
| harness | 92.3% | 216 / 234 |
| intl402 | 0.0% | 0 / 6,788 |
| language | 77.3% | 34,579 / 44,709 |
| staging | 66.5% | 1,857 / 2,791 |

| Outcome | Variants | Share of all variants |
| --- | ---: | ---: |
| pass | 79,218 | 76.65% |
| fail | 2,756 | 2.67% |
| unsupported | 9,241 | 8.94% |
| skip | 10,734 | 10.39% |
| resource-limit | 1,384 | 1.34% |
| harness-error | 0 | 0.00% |
| crash | 19 | 0.02% |

Pass means the expected result was met, including expected negative-test errors.
Fail means an attempted test did not meet its expectation. Unsupported means
the interpreter explicitly rejected a capability. Skipped tests were not executed
and establish neither support nor a semantic failure.

The report retains **exit code 2**, because **19 existing driver crashes/unexpected
exits** remain. There are no harness errors, input errors, timeouts, output-limit
results or cancellations. All selected variants completed; this is not a clean
full-suite pass. These 19 crash identities are unchanged from November 30.

## Feature changes and three-day comparison

The current source implements ArrayBuffer, DataView and all twelve typed-array
constructors, including Float16 and BigInt, resizable buffers, transfer/detachment,
views over the same buffer, indexed properties and typed-array methods. Uint8Array
supports base64 and hex encoding. The runner now supports Test262 async completion
and bounded job draining; async variants are no longer skipped as a class.

Fresh full runs compared November 30 revision `d81f6fa3` with `8851071a`:

| Measurement | November 30 | December 3 |
| --- | ---: | ---: |
| Passing variants | 64,609 | 79,218 |
| Passing share of all 103,352 variants | 62.51% | 76.65% |
| Harness errors | 3,847 | 0 |
| Skipped variants | 21,413 | 10,734 |

That is **14,609 additional passes (+14.14 percentage points), with zero pass
regressions**. All variant identities and source hashes match. Transformed inputs
match for all 81,939 variants attempted by both revisions; 10,679 formerly skipped
variants are newly attempted. Today's run also reproduces every status in the
earlier December 3 full run. See the [comparison data](data/test262-three-day-summary.json).

In the five binary API families, 4,956 of 6,038 variants pass. Remaining failures
require immutable buffers (84) or Proxy (22); 142 hit the original step limit and
834 remain explicitly skipped. Larger-budget diagnostic passes are excluded from
this score. Modules/dynamic import, Intl, SharedArrayBuffer/Atomics, agents and
other Test262 host services remain unsupported or outside the runner's profile.

## Time and reproducibility

| Measurement | Wall time |
| --- | --- |
| Total runner time | 792.6 seconds (13.21 minutes) |
| Native driver build and coverage | 75.2 seconds (1.25 minutes) |
| Variant execution | 683.4 seconds (11.39 minutes) |
| Other setup and harness checks | 34.0 seconds (0.57 minutes) |

- Test262 revision: [`2e58f87d`](https://github.com/tc39/test262/commit/2e58f87d8350ad51224617a041c6e041d52f8444), clean checkout.
- Windows x64, Node v26.13.0, **8 workers**; command: `npm run test262 -- --jobs 8`.
- No filter; default feature policy; 100,000 steps, 64 calls, parse depth 128,
  evaluation depth 256, 100,000 source units, 10,000 ms deadline and 1 MiB output cap per variant.
- Pinned compiler, static-only build, separate zero-dynamic coverage and assertion/async harness controls all passed.

This is one run, not a benchmark average. A historical run executed concurrently
for part of the measurement; timing should not be compared as a performance claim.
The [current JSON summary](data/test262-summary.json) records exact counts, groups,
limits, policy, environment and report/driver hashes. Its raw report remains local
at `build/test262-runs/run-nrVYDL/report.json`; this page does not link a published
December 3 report archive. The [November 22 snapshot and evidence links](test262-2026-11-22.md)
are historical and do not represent these results or current source features.

## Results by API

Pass / all includes skips. A 100% row applies only to this corpus and profile;
a 0% row consisting entirely of skips is untested. Limits combines resource,
wall-time and output limits. Errors combines input/harness errors, crashes and
cancellations; the overall counts and JSON retain their separate categories.
Groups follow Test262 directories rather than a hand-curated support list.

| Area | Pass / all | Pass | Fail | Skip | Unsupported | Limits | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| AbstractModuleSource | 0.0% | 0 | 0 | 8 | 0 | 0 | 0 |
| AggregateError | 88.0% | 44 | 4 | 2 | 0 | 0 | 0 |
| Array | 94.7% | 5,793 | 250 | 32 | 0 | 44 | 0 |
| ArrayBuffer | 78.7% | 348 | 38 | 56 | 0 | 0 | 0 |
| ArrayIteratorPrototype | 95.7% | 44 | 0 | 2 | 0 | 0 | 0 |
| AsyncDisposableStack | 0.0% | 0 | 206 | 2 | 0 | 0 | 0 |
| AsyncFromSyncIteratorPrototype | 100.0% | 76 | 0 | 0 | 0 | 0 | 0 |
| AsyncFunction | 94.4% | 34 | 0 | 2 | 0 | 0 | 0 |
| AsyncGeneratorFunction | 82.6% | 38 | 0 | 4 | 4 | 0 | 0 |
| AsyncGeneratorPrototype | 100.0% | 96 | 0 | 0 | 0 | 0 | 0 |
| AsyncIteratorPrototype | 100.0% | 26 | 0 | 0 | 0 | 0 | 0 |
| Atomics | 0.0% | 0 | 10 | 768 | 0 | 0 | 0 |
| BigInt | 96.1% | 148 | 0 | 2 | 0 | 4 | 0 |
| Boolean | 98.0% | 99 | 0 | 2 | 0 | 0 | 0 |
| DataView | 77.0% | 862 | 22 | 236 | 0 | 0 | 0 |
| Date | 99.5% | 1,214 | 0 | 6 | 0 | 0 | 0 |
| decodeURI | 70.9% | 78 | 0 | 0 | 0 | 32 | 0 |
| decodeURIComponent | 71.4% | 80 | 0 | 0 | 0 | 32 | 0 |
| DisposableStack | 93.5% | 174 | 10 | 2 | 0 | 0 | 0 |
| encodeURI | 77.4% | 48 | 0 | 0 | 0 | 14 | 0 |
| encodeURIComponent | 80.6% | 50 | 0 | 0 | 0 | 12 | 0 |
| Error | 59.1% | 110 | 66 | 10 | 0 | 0 | 0 |
| eval | 100.0% | 20 | 0 | 0 | 0 | 0 | 0 |
| FinalizationRegistry | 0.0% | 0 | 0 | 94 | 0 | 0 | 0 |
| Function | 89.7% | 801 | 47 | 26 | 17 | 2 | 0 |
| GeneratorFunction | 87.0% | 40 | 0 | 4 | 2 | 0 | 0 |
| GeneratorPrototype | 100.0% | 122 | 0 | 0 | 0 | 0 | 0 |
| global | 100.0% | 56 | 0 | 0 | 0 | 0 | 0 |
| Infinity | 100.0% | 10 | 0 | 0 | 0 | 0 | 0 |
| isFinite | 100.0% | 30 | 0 | 0 | 0 | 0 | 0 |
| isNaN | 100.0% | 30 | 0 | 0 | 0 | 0 | 0 |
| Iterator | 82.7% | 1,132 | 234 | 2 | 0 | 0 | 0 |
| JSON | 88.0% | 292 | 36 | 4 | 0 | 0 | 0 |
| Map | 99.0% | 401 | 0 | 4 | 0 | 0 | 0 |
| MapIteratorPrototype | 100.0% | 22 | 0 | 0 | 0 | 0 | 0 |
| Math | 96.0% | 628 | 20 | 0 | 0 | 6 | 0 |
| NaN | 100.0% | 10 | 0 | 0 | 0 | 0 | 0 |
| NativeErrors | 93.6% | 176 | 0 | 12 | 0 | 0 | 0 |
| Number | 99.4% | 676 | 2 | 2 | 0 | 0 | 0 |
| Object | 98.1% | 6,674 | 116 | 8 | 0 | 4 | 0 |
| parseFloat | 98.1% | 106 | 0 | 0 | 0 | 2 | 0 |
| parseInt | 94.5% | 104 | 0 | 0 | 0 | 6 | 0 |
| Promise | 87.8% | 1,280 | 176 | 2 | 0 | 0 | 0 |
| Proxy | 0.0% | 0 | 524 | 74 | 9 | 0 | 0 |
| Reflect | 93.5% | 286 | 20 | 0 | 0 | 0 | 0 |
| RegExp | 66.0% | 2,478 | 2 | 24 | 358 | 894 | 0 |
| RegExpStringIteratorPrototype | 100.0% | 34 | 0 | 0 | 0 | 0 | 0 |
| Set | 99.5% | 760 | 0 | 4 | 0 | 0 | 0 |
| SetIteratorPrototype | 100.0% | 22 | 0 | 0 | 0 | 0 | 0 |
| ShadowRealm | 0.0% | 0 | 114 | 10 | 0 | 0 | 0 |
| SharedArrayBuffer | 0.0% | 0 | 0 | 208 | 0 | 0 | 0 |
| String | 99.1% | 2,422 | 0 | 6 | 13 | 2 | 0 |
| StringIteratorPrototype | 100.0% | 14 | 0 | 0 | 0 | 0 | 0 |
| SuppressedError | 86.4% | 38 | 4 | 2 | 0 | 0 | 0 |
| Symbol | 81.3% | 156 | 2 | 34 | 0 | 0 | 0 |
| Temporal | 97.1% | 8,964 | 250 | 0 | 0 | 18 | 0 |
| ThrowTypeError | 92.9% | 26 | 0 | 2 | 0 | 0 | 0 |
| TypedArray | 84.7% | 2,448 | 26 | 280 | 0 | 136 | 0 |
| TypedArrayConstructors | 80.9% | 1,170 | 16 | 254 | 0 | 6 | 0 |
| Uint8Array | 91.4% | 128 | 4 | 8 | 0 | 0 | 0 |
| undefined | 100.0% | 12 | 0 | 0 | 0 | 0 | 0 |
| WeakMap | 87.5% | 246 | 0 | 2 | 33 | 0 | 0 |
| WeakRef | 0.0% | 0 | 0 | 58 | 0 | 0 | 0 |
| WeakSet | 90.6% | 154 | 0 | 2 | 14 | 0 | 0 |

## Results by language area

<details>
<summary>Expand language, Annex B, Intl, harness and staging details (2026-12-03)</summary>

| Area | Pass / all | Pass | Fail | Skip | Unsupported | Limits | Errors |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| annexB/built-ins | 91.7% | 442 | 0 | 32 | 2 | 6 | 0 |
| annexB/language | 88.7% | 794 | 1 | 71 | 29 | 0 | 0 |
| harness | 92.3% | 216 | 0 | 16 | 0 | 2 | 0 |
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
| arguments-object | 98.9% | 455 | 2 | 0 | 3 | 0 | 0 |
| asi | 65.7% | 134 | 0 | 0 | 70 | 0 | 0 |
| block-scope | 35.5% | 102 | 0 | 0 | 185 | 0 | 0 |
| comments | 49.4% | 40 | 0 | 1 | 36 | 4 | 0 |
| computed-property-names | 100.0% | 96 | 0 | 0 | 0 | 0 | 0 |
| destructuring | 97.3% | 36 | 0 | 0 | 1 | 0 | 0 |
| directive-prologue | 96.8% | 60 | 0 | 0 | 2 | 0 | 0 |
| eval-code | 46.7% | 212 | 184 | 6 | 51 | 0 | 1 |
| export | 0.0% | 0 | 0 | 3 | 0 | 0 | 0 |
| expressions | 0.0% | 0 | 0 | 0 | 0 | 1 | 0 |
| expressions/addition | 100.0% | 95 | 0 | 0 | 0 | 0 | 0 |
| expressions/array | 100.0% | 104 | 0 | 0 | 0 | 0 | 0 |
| expressions/arrow-function | 74.8% | 481 | 1 | 0 | 161 | 0 | 0 |
| expressions/assignment | 84.2% | 716 | 0 | 0 | 134 | 0 | 0 |
| expressions/assignmenttargettype | 2.7% | 17 | 0 | 6 | 604 | 0 | 0 |
| expressions/async-arrow-function | 46.4% | 51 | 1 | 0 | 58 | 0 | 0 |
| expressions/async-function | 47.2% | 76 | 2 | 0 | 83 | 0 | 0 |
| expressions/async-generator | 85.1% | 1,032 | 2 | 50 | 128 | 0 | 0 |
| expressions/await | 81.8% | 36 | 0 | 0 | 8 | 0 | 0 |
| expressions/bitwise-and | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/bitwise-not | 100.0% | 32 | 0 | 0 | 0 | 0 | 0 |
| expressions/bitwise-or | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/bitwise-xor | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/call | 93.0% | 159 | 0 | 1 | 6 | 5 | 0 |
| expressions/class | 86.6% | 7,036 | 8 | 120 | 963 | 0 | 0 |
| expressions/coalesce | 78.3% | 36 | 0 | 0 | 8 | 2 | 0 |
| expressions/comma | 90.9% | 10 | 0 | 0 | 0 | 1 | 0 |
| expressions/compound-assignment | 91.5% | 721 | 0 | 0 | 67 | 0 | 0 |
| expressions/concatenation | 100.0% | 10 | 0 | 0 | 0 | 0 | 0 |
| expressions/conditional | 85.7% | 36 | 0 | 0 | 4 | 2 | 0 |
| expressions/delete | 96.1% | 99 | 0 | 0 | 4 | 0 | 0 |
| expressions/division | 97.8% | 87 | 0 | 0 | 0 | 2 | 0 |
| expressions/does-not-equals | 100.0% | 75 | 0 | 0 | 0 | 0 | 0 |
| expressions/dynamic-import | 0.0% | 0 | 0 | 38 | 1,862 | 0 | 0 |
| expressions/equals | 100.0% | 93 | 0 | 0 | 0 | 0 | 0 |
| expressions/exponentiation | 84.1% | 74 | 0 | 0 | 14 | 0 | 0 |
| expressions/function | 87.2% | 422 | 1 | 0 | 61 | 0 | 0 |
| expressions/generators | 84.6% | 462 | 1 | 2 | 81 | 0 | 0 |
| expressions/greater-than | 100.0% | 97 | 0 | 0 | 0 | 0 | 0 |
| expressions/greater-than-or-equal | 100.0% | 85 | 0 | 0 | 0 | 0 | 0 |
| expressions/grouping | 100.0% | 16 | 0 | 0 | 0 | 0 | 0 |
| expressions/import.meta | 0.0% | 0 | 0 | 17 | 10 | 0 | 0 |
| expressions/in | 85.5% | 59 | 0 | 0 | 10 | 0 | 0 |
| expressions/instanceof | 100.0% | 85 | 0 | 0 | 0 | 0 | 0 |
| expressions/left-shift | 100.0% | 89 | 0 | 0 | 0 | 0 | 0 |
| expressions/less-than | 100.0% | 89 | 0 | 0 | 0 | 0 | 0 |
| expressions/less-than-or-equal | 100.0% | 93 | 0 | 0 | 0 | 0 | 0 |
| expressions/logical-and | 97.1% | 33 | 0 | 0 | 0 | 1 | 0 |
| expressions/logical-assignment | 91.3% | 126 | 0 | 0 | 12 | 0 | 0 |
| expressions/logical-not | 100.0% | 38 | 0 | 0 | 0 | 0 | 0 |
| expressions/logical-or | 97.1% | 33 | 0 | 0 | 0 | 1 | 0 |
| expressions/member-expression | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |
| expressions/modulus | 97.5% | 77 | 0 | 0 | 0 | 2 | 0 |
| expressions/multiplication | 97.5% | 77 | 0 | 0 | 0 | 2 | 0 |
| expressions/new | 91.5% | 108 | 0 | 2 | 8 | 0 | 0 |
| expressions/new.target | 85.7% | 24 | 0 | 0 | 4 | 0 | 0 |
| expressions/object | 85.3% | 1,922 | 16 | 25 | 289 | 0 | 0 |
| expressions/optional-chaining | 68.4% | 52 | 0 | 0 | 24 | 0 | 0 |
| expressions/postfix-decrement | 66.2% | 43 | 0 | 0 | 22 | 0 | 0 |
| expressions/postfix-increment | 65.2% | 43 | 0 | 0 | 23 | 0 | 0 |
| expressions/prefix-decrement | 74.1% | 43 | 0 | 0 | 15 | 0 | 0 |
| expressions/prefix-increment | 75.4% | 43 | 0 | 0 | 14 | 0 | 0 |
| expressions/property-accessors | 95.2% | 40 | 0 | 0 | 2 | 0 | 0 |
| expressions/relational | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |
| expressions/right-shift | 100.0% | 73 | 0 | 0 | 0 | 0 | 0 |
| expressions/strict-does-not-equals | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/strict-equals | 100.0% | 59 | 0 | 0 | 0 | 0 | 0 |
| expressions/subtraction | 100.0% | 75 | 0 | 0 | 0 | 0 | 0 |
| expressions/super | 98.9% | 182 | 0 | 2 | 0 | 0 | 0 |
| expressions/tagged-template | 91.7% | 44 | 0 | 2 | 0 | 2 | 0 |
| expressions/template-literal | 71.9% | 82 | 0 | 0 | 32 | 0 | 0 |
| expressions/this | 81.8% | 9 | 0 | 0 | 2 | 0 | 0 |
| expressions/typeof | 93.8% | 30 | 2 | 0 | 0 | 0 | 0 |
| expressions/unary-minus | 100.0% | 28 | 0 | 0 | 0 | 0 | 0 |
| expressions/unary-plus | 100.0% | 34 | 0 | 0 | 0 | 0 | 0 |
| expressions/unsigned-right-shift | 100.0% | 89 | 0 | 0 | 0 | 0 | 0 |
| expressions/void | 100.0% | 18 | 0 | 0 | 0 | 0 | 0 |
| expressions/yield | 89.4% | 110 | 4 | 0 | 9 | 0 | 0 |
| function-code | 100.0% | 281 | 0 | 0 | 0 | 0 | 0 |
| future-reserved-words | 81.2% | 69 | 0 | 0 | 16 | 0 | 0 |
| global-code | 45.3% | 34 | 0 | 25 | 16 | 0 | 0 |
| identifier-resolution | 68.2% | 15 | 0 | 0 | 7 | 0 | 0 |
| identifiers | 55.1% | 295 | 0 | 0 | 230 | 10 | 0 |
| import | 0.0% | 0 | 0 | 123 | 12 | 0 | 0 |
| keywords | 0.0% | 0 | 0 | 0 | 50 | 0 | 0 |
| line-terminators | 58.5% | 48 | 0 | 0 | 34 | 0 | 0 |
| literals | 80.0% | 833 | 0 | 0 | 200 | 6 | 2 |
| module-code | 0.3% | 2 | 0 | 596 | 4 | 0 | 0 |
| punctuators | 9.1% | 2 | 0 | 0 | 20 | 0 | 0 |
| reserved-words | 52.8% | 28 | 0 | 1 | 24 | 0 | 0 |
| rest-parameters | 90.9% | 20 | 0 | 0 | 2 | 0 | 0 |
| source-text | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |
| statementList | 100.0% | 160 | 0 | 0 | 0 | 0 | 0 |
| statements/async-function | 57.9% | 77 | 2 | 0 | 54 | 0 | 0 |
| statements/async-generator | 88.0% | 519 | 1 | 24 | 46 | 0 | 0 |
| statements/await-using | 1.6% | 3 | 0 | 6 | 179 | 0 | 0 |
| statements/block | 45.0% | 18 | 0 | 0 | 20 | 2 | 0 |
| statements/break | 40.0% | 16 | 0 | 0 | 24 | 0 | 0 |
| statements/class | 86.8% | 7,605 | 24 | 106 | 1,031 | 0 | 0 |
| statements/const | 81.2% | 220 | 0 | 0 | 51 | 0 | 0 |
| statements/continue | 45.8% | 22 | 0 | 0 | 26 | 0 | 0 |
| statements/debugger | 0.0% | 0 | 0 | 0 | 4 | 0 | 0 |
| statements/do-while | 57.1% | 40 | 0 | 0 | 29 | 1 | 0 |
| statements/empty | 100.0% | 4 | 0 | 0 | 0 | 0 | 0 |
| statements/expression | 66.7% | 4 | 0 | 0 | 2 | 0 | 0 |
| statements/for | 86.9% | 659 | 1 | 0 | 94 | 4 | 0 |
| statements/for-await-of | 92.8% | 2,255 | 0 | 144 | 32 | 0 | 0 |
| statements/for-in | 59.7% | 123 | 0 | 0 | 83 | 0 | 0 |
| statements/for-of | 88.6% | 1,277 | 6 | 2 | 153 | 4 | 0 |
| statements/function | 85.3% | 668 | 1 | 0 | 113 | 0 | 1 |
| statements/generators | 86.5% | 441 | 1 | 0 | 68 | 0 | 0 |
| statements/if | 52.8% | 66 | 1 | 0 | 56 | 2 | 0 |
| statements/labeled | 43.2% | 16 | 0 | 2 | 18 | 1 | 0 |
| statements/let | 89.5% | 257 | 1 | 0 | 29 | 0 | 0 |
| statements/return | 96.8% | 30 | 0 | 0 | 0 | 1 | 0 |
| statements/switch | 35.2% | 76 | 0 | 0 | 137 | 3 | 0 |
| statements/throw | 100.0% | 28 | 0 | 0 | 0 | 0 | 0 |
| statements/try | 85.1% | 330 | 0 | 0 | 55 | 3 | 0 |
| statements/using | 3.2% | 5 | 0 | 4 | 145 | 0 | 0 |
| statements/variable | 75.7% | 234 | 0 | 0 | 75 | 0 | 0 |
| statements/while | 58.3% | 42 | 1 | 0 | 28 | 1 | 0 |
| statements/with | 0.5% | 1 | 0 | 0 | 181 | 0 | 0 |
| types | 87.7% | 185 | 2 | 4 | 20 | 0 | 0 |
| white-space | 64.2% | 86 | 0 | 0 | 48 | 0 | 0 |
| staging | 100.0% | 8 | 0 | 0 | 0 | 0 | 0 |
| staging/built-ins | 62.5% | 10 | 0 | 6 | 0 | 0 | 0 |
| staging/decorators | 14.3% | 2 | 0 | 0 | 12 | 0 | 0 |
| staging/explicit-resource-management | 24.8% | 26 | 24 | 3 | 52 | 0 | 0 |
| staging/set-methods | 100.0% | 6 | 0 | 0 | 0 | 0 | 0 |
| staging/sm | 68.4% | 1,799 | 267 | 243 | 208 | 99 | 15 |
| staging/source-phase-imports | 0.0% | 0 | 0 | 2 | 2 | 0 | 0 |
| staging/Temporal | 100.0% | 4 | 0 | 0 | 0 | 0 | 0 |
| staging/top-level-await | 0.0% | 0 | 0 | 1 | 0 | 0 | 0 |
| staging/Uint8Array | 100.0% | 2 | 0 | 0 | 0 | 0 | 0 |

</details>

## Why tests were skipped

Async completion is supported. Remaining skips cover Intl, modules, unsupported
host services and the feature policy below. The conservative host-service scan
can match comments and strings; it scans for `$262` and, in non-async tests,
`$DONE`. These profile skips do not certify a semantic failure.
See the [runner guide](../tools/test262/README.md).

| Recorded reason | Variants |
| --- | ---: |
| profile:Intl | 6,788 |
| profile:test262-host-services | 1,639 |
| profile:module | 843 |
| feature:SharedArrayBuffer: shared memory is not implemented | 606 |
| feature:Atomics: agent and shared-memory services are not implemented | 592 |
| feature:FinalizationRegistry: finalization host jobs are not implemented | 96 |
| feature:IsHTMLDDA: the host does not provide IsHTMLDDA | 84 |
| feature:WeakRef: weak-reference host jobs are not implemented | 68 |
| profile:CanBlockIsTrue | 14 |
| profile:CanBlockIsFalse | 4 |

## Refreshing the snapshot

Run the full command from the [runner guide](../tools/test262/README.md), recording
the clean corpus and tested source revisions. Derive the headline, every area/API
row, outcomes and skip reasons from that same report, and update this page and
`docs/data/test262-summary.json` together. Group by `test/built-ins/<API>`,
`test/language/{expressions,statements}/<area>`, or the first two directories
below `test/`, excluding filenames. Preserve every outcome and denominator.
Keep old snapshots under explicit dates, and distinguish current source results
from separately versioned release binaries. Do not infer support from skips,
diagnostic runs with relaxed limits, or a filtered selection.

## Historical implementation comparisons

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
