# Big wins for Test262

When you finish and verify an item, delete its section from this file. When you finish the last item, delete `BIG-WINS.md` itself.

Items are ordered by estimated gain in percentage points of the full suite. Difficulty runs from 1 (small, isolated change) to 5 (subsystem work). The [2026-11-22 native snapshot](docs/test262.md) passed 63,641 of 103,352 variants (61.58%), including skips in the denominator. Estimates overlap where a test needs multiple features. Use the same corpus revision and denominator to measure actual gains.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [compiler contract](docs/compiler-contract.md) before implementation. For each item, capture a focused before-and-after run with `npm run test262 -- --filter <path-fragment>`, using the same corpus and execution limits. The [runner guide](tools/test262/README.md) explains setup, skip policy, and result categories. Report newly passing variants and remaining blockers in the PR.

## Async test completion · +8.5–9.5 points · difficulty 2/5

The runner skips 10,815 async variants. Rift already supports promise jobs, async generators, and `for await`. On a different local corpus, 349 of 400 randomly sampled async variants completed with a diagnostic Node runner.

Start in `tools/test262/runner-input.mjs`. Both the async flag and the later scan for `$DONE` can skip a test. Give async tests a per-variant completion hook in the observation driver, then use `drainScriptJobs` to run guest jobs. Count success only after exactly one successful completion and a clean drain. Exercise success, failure, duplicate calls, missing completion, and a job failing after completion. Start the native comparison with `language/statements/for-await-of`.

## Intl and non-ISO Temporal calendars · +5.5–6.5 points · difficulty 5/5

All 6,788 `intl402` variants were skipped. Of those, 4,080 live under `intl402/Temporal`. Start by grouping that directory by calendar operations, time-zone behavior, and locale formatting. This separates calendar arithmetic from tests that need a formatter or locale data.

Trace ISO assumptions in `src/temporal/temporal-calendar.ts` and `src/temporal/temporal-calendar-parse.ts`. Choose a source of locale and calendar data usable in both execution lanes. A first slice is calendar identifier handling and `Temporal.PlainDate` field conversion for one non-ISO calendar. For Intl builtins, start with locale canonicalization and negotiation shared by constructors. Enable the slice in the runner and compare `intl402/Temporal/PlainDate` and `intl402/Locale` separately.

## ArrayBuffer, DataView, and typed arrays · +4.8–5.4 points · difficulty 5/5

The five binary API families had 5,204 non-skipped variants without a pass. Across the suite, 3,847 harness errors came from helpers loading unavailable typed-array constructors. Getting a helper to load exposes the test body, which can still fail.

Start with a guest byte store, `ArrayBuffer` allocation, and views sharing the same bytes. Wire constructors into `src/realm.ts`; study the object operations in `src/runtime.ts` and the array exotic behavior in `src/array-object.ts`. Prove aliasing with a `Uint8Array` write and a `DataView` read. Then cover numeric and BigInt element conversions, endianness, indexed property descriptors, resizing, and detached views. Measure `built-ins/ArrayBuffer`, `DataView`, `TypedArray`, `TypedArrayConstructors`, and `Uint8Array` separately.

## Parser early errors · +4.0–5.2 points · difficulty 4/5

A local scan found 6,022 parse-negative variants that Rift classified as unsupported syntax or declaration conflicts. In `src/parser.ts`, start with assignment targets, then binding identifiers and class bodies. `language/expressions/assignmenttargettype` is a focused first comparison.

Pick one grammar rule. Pair a test that must throw a parse-phase `SyntaxError` with a nearby valid script, including strict and sloppy cases where the rule differs. Trace the rejection through `src/script-record.ts`, `src/host/script-observation.ts`, and the runner verdict. Preserve the unsupported result for grammar Rift cannot yet distinguish. Verify that a parse-negative test body never executes.

## ES modules and dynamic import · +1.4–2.4 points · difficulty 5/5

The snapshot had 843 module-profile skips and zero passes among 1,900 dynamic-import variants. Some dynamic imports occur in ordinary scripts. Async completion is a dependency for measuring many of them.

Start alongside the script records in `src/script-record.ts` with a distinct Module parse goal. Use a two-file fixture to drive host resolution, linking, and evaluation. Import a mutable binding and verify that the importer sees updates. Extend to cycles, namespaces, resolution errors, `import()` promise settlement, and top-level await. Keep fixture loading in the host. Compare `language/module-code` and `language/expressions/dynamic-import`, preserving the expected error phase.

## SharedArrayBuffer, Atomics, and agents · +0.8–1.2 points · difficulty 5/5

The feature policy skipped 1,068 variants for shared memory or Atomics. Build on the binary backing store above. Start with shared storage and single-agent `Atomics.load`, `store`, and `add` on integer typed arrays. Check alignment, bounds, coercion order, and results for both Number and BigInt views.

Use the host boundary for agent startup, shared-buffer broadcast, and reporting. Add two-agent visibility and wait/notify tests with deadlines. Track `CanBlockIsTrue` and `CanBlockIsFalse` separately. Use `--no-feature-skips` for focused probes under `built-ins/Atomics`; the runner also checks profile flags in `tools/test262/runner-input.mjs`.

## RegExp Unicode sets and execution limits · +0.7–1.2 points · difficulty 4/5

The RegExp bucket recorded 358 unsupported variants and 890 resource stops. Start with `built-ins/RegExp/unicodeSets`. Extend the grammar and pattern representation in `src/regexp/regexp-pattern.ts` and `src/regexp/regexp-pattern-types.ts` for the `v` flag, including intersection, subtraction, and properties of strings. Test both accepted patterns and syntax errors.

For resource stops, inspect the reported limit and reproduce a representative case before changing the matcher. Distinguish guest harness loops exhausting their step budget from expensive work in `src/regexp/regexp-matcher.ts`. Re-run with the original budgets and verify that existing `u`-mode behavior still passes.

## Test262 host services · +0.5–1.0 points · difficulty 3/5

The runner skipped 1,635 variants after finding `$262` or `$DONE` in test or harness text, including some comments and strings. Inventory actual calls by service. Start with `$262.createRealm()` and its `global` and `evalScript` behavior in `src/host/script-observation.ts`. Use the existing Script Realm and evaluator. Test that globals and intrinsic constructors are distinct and that errors carry the originating realm's constructor.

Add `$262.detachArrayBuffer` once backing stores support detachment. Narrow the scan in `tools/test262/runner-input.mjs` as services land. Use the path fragment `proto-from-ctor-realm` for an initial cross-realm comparison. Track async completion and agents under their own items to avoid double-counting.

## Proxy · +0.5–0.9 points · difficulty 5/5

None of the 607 direct Proxy variants passed. Trace a property read through `src/runtime.ts`, `src/builtins/reflect.ts`, and guest member access. Start with `Proxy`, `Proxy.revocable`, and `[[Get]]`. Test absent-trap forwarding, receiver identity, a throwing trap, revocation, and invariants for a frozen target property.

Extend dispatch to writes, descriptors, own keys, prototypes, extensibility, calls, and construction. Exercise each trap through both Reflect and ordinary guest syntax where applicable. Start with `built-ins/Proxy/get/`, then run `built-ins/Proxy` and `built-ins/Reflect` together as regression coverage.
