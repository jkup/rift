# Big wins for Test262

When you finish and verify an item, delete its section from this file. When you finish the last item, delete `BIG-WINS.md` itself.

The [current full native report](docs/test262.md) passed **79,218 of 103,352 variants (76.65%) on 2026-12-03**, including skips in the denominator. Async completion and binary APIs are implemented and removed from this backlog. Counts below use that run. The order retains the original planning priorities; it is not a measured ranking of remaining gains. Difficulty is an estimate from 1 (small, isolated change) to 5 (subsystem work). Earlier percentage-gain estimates have been removed because they have not been re-estimated against the new feature set. Use the same corpus revision and denominator to measure actual gains; overlapping dependencies cannot be added as independent gains.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [compiler contract](docs/compiler-contract.md) before implementation. For each item, capture a focused before-and-after run with `npm run test262 -- --filter <path-fragment>`, using the same corpus and execution limits. The [runner guide](tools/test262/README.md) explains setup, skip policy, and result categories. Report newly passing variants and remaining blockers in the PR.

## Intl and non-ISO Temporal calendars · difficulty 5/5

All 6,788 `intl402` variants were skipped. Of those, 4,080 live under `intl402/Temporal`. Start by grouping that directory by calendar operations, time-zone behavior, and locale formatting. This separates calendar arithmetic from tests that need a formatter or locale data.

Trace ISO assumptions in `src/temporal/temporal-calendar.ts` and `src/temporal/temporal-calendar-parse.ts`. Choose a source of locale and calendar data usable in both execution lanes. A first slice is calendar identifier handling and `Temporal.PlainDate` field conversion for one non-ISO calendar. For Intl builtins, start with locale canonicalization and negotiation shared by constructors. Enable the slice in the runner and compare `intl402/Temporal/PlainDate` and `intl402/Locale` separately.

## Parser early errors · difficulty 4/5

The current run classified 6,294 parse-negative variants as unsupported. That includes grammar Rift cannot yet distinguish from an early error; it is not a count of immediately recoverable passes. In `src/parser.ts`, start with assignment targets, then binding identifiers and class bodies. `language/expressions/assignmenttargettype` is a focused first comparison.

Pick one grammar rule. Pair a test that must throw a parse-phase `SyntaxError` with a nearby valid script, including strict and sloppy cases where the rule differs. Trace the rejection through `src/script-record.ts`, `src/host/script-observation.ts`, and the runner verdict. Preserve the unsupported result for grammar Rift cannot yet distinguish. Verify that a parse-negative test body never executes.

## ES modules and dynamic import · difficulty 5/5

The current run has 843 module-profile skips. Of 1,900 dynamic-import variants, 1,862 are unsupported and 38 are skipped; none pass. Some dynamic imports occur in ordinary scripts. The runner's async completion support can now measure their promise settlement.

Start alongside the script records in `src/script-record.ts` with a distinct Module parse goal. Use a two-file fixture to drive host resolution, linking, and evaluation. Import a mutable binding and verify that the importer sees updates. Extend to cycles, namespaces, resolution errors, `import()` promise settlement, and top-level await. Keep fixture loading in the host. Compare `language/module-code` and `language/expressions/dynamic-import`, preserving the expected error phase.

## SharedArrayBuffer, Atomics, and agents · difficulty 5/5

The feature policy skipped 1,198 variants for shared memory or Atomics (606 and 592 respectively); agent-profile skips are counted separately. Build on the guest binary backing store. Start with shared storage and single-agent `Atomics.load`, `store`, and `add` on integer typed arrays. Check alignment, bounds, coercion order, and results for both Number and BigInt views.

Use the host boundary for agent startup, shared-buffer broadcast, and reporting. Add two-agent visibility and wait/notify tests with deadlines. Track `CanBlockIsTrue` and `CanBlockIsFalse` separately. Use `--no-feature-skips` for focused probes under `built-ins/Atomics`; the runner also checks profile flags in `tools/test262/runner-input.mjs`.

## RegExp Unicode sets and execution limits · difficulty 4/5

The RegExp bucket recorded 358 unsupported variants and 894 resource stops. Start with `built-ins/RegExp/unicodeSets`. Extend the grammar and pattern representation in `src/regexp/regexp-pattern.ts` and `src/regexp/regexp-pattern-types.ts` for the `v` flag, including intersection, subtraction, and properties of strings. Test both accepted patterns and syntax errors.

For resource stops, inspect the reported limit and reproduce a representative case before changing the matcher. Distinguish guest harness loops exhausting their step budget from expensive work in `src/regexp/regexp-matcher.ts`. Re-run with the original budgets and verify that existing `u`-mode behavior still passes.

## Test262 host services · difficulty 3/5

The runner skipped 1,639 variants after finding `$262`, or `$DONE` in a non-async test, in test or harness text, including some comments and strings. Async `$DONE` completion is supported. Inventory actual calls by service. Start with `$262.createRealm()` and its `global` and `evalScript` behavior in `src/host/script-observation.ts`. Use the existing Script Realm and evaluator. Test that globals and intrinsic constructors are distinct and that errors carry the originating realm's constructor.

Wire `$262.detachArrayBuffer` to the existing guest-buffer detachment operation. Narrow the scan in `tools/test262/runner-input.mjs` as services land. Use the path fragment `proto-from-ctor-realm` for an initial cross-realm comparison. Async completion is implemented; track agents under their own item to avoid double-counting.

## Proxy · difficulty 5/5

None of the 607 direct Proxy variants passed: 524 fail, 9 are unsupported and 74 are skipped. Proxy also blocks 22 variants in the binary API families. Trace a property read through `src/runtime.ts`, `src/builtins/reflect.ts`, and guest member access. Start with `Proxy`, `Proxy.revocable`, and `[[Get]]`. Test absent-trap forwarding, receiver identity, a throwing trap, revocation, and invariants for a frozen target property.

Extend dispatch to writes, descriptors, own keys, prototypes, extensibility, calls, and construction. Exercise each trap through both Reflect and ordinary guest syntax where applicable. Start with `built-ins/Proxy/get/`, then run `built-ins/Proxy` and `built-ins/Reflect` together as regression coverage.
