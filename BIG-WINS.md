# Big wins for Test262

When you finish and verify an item, delete its section from this file. When you finish the last item, delete `BIG-WINS.md` itself.

The [current full native report](docs/test262.md) passed **91,795 of 103,352 variants (88.82%) on 2026-12-06**, including skips in the denominator. This adds 7,581 passes over the December 5 baseline with zero pass regressions. Script, RegExp and standard module work is integrated. ICU4X foundation work is committed but is not yet enabled in the guest Intl or non-ISO Temporal APIs.

Counts below come from that full run and identify observed blockers, not guaranteed gains. Proposal APIs are included in this corpus; completing this backlog does not establish conformance to a particular ECMAScript edition. Keep the same corpus revision, feature policy and execution limits for comparisons. Complete and verify each unit before moving to the next.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [compiler contract](docs/compiler-contract.md) before implementation. For each item, capture a focused before-and-after run with `npm run test262 -- --filter <path-fragment>`, using the same corpus and execution limits. The [runner guide](tools/test262/README.md) explains setup, skip policy, and result categories. Report newly passing variants and remaining blockers in the PR.

## Array.fromAsync · difficulty 3/5

All 186 failing Array variants are under Array.fromAsync. Implement ordered async and sync iteration, array-like input, mapping, constructor behavior, awaiting and iterator closing using guest promises and completion records.

## Iterator.concat, zip and zipKeyed · difficulty 3/5

There are 228 failing variants: 74 concat, 70 zip and 84 zipKeyed. Complete each method's lazy evaluation, input acquisition, closing and abrupt-completion behavior. Verify the pinned corpus's proposal algorithms and options before implementation.

## Promise.allKeyed and allSettledKeyed · difficulty 3/5

There are 174 failing variants: 88 allKeyed and 86 allSettledKeyed. Implement property enumeration, capability construction, resolve lookup and per-entry settlement order without host promises.

## Error.prototype.stack · difficulty 3/5

There are 68 failing variants. Implement the pinned proposal's accessor, branding, property and cross-realm behavior. Preserve guest error provenance and keep host implementation stacks outside guest state.

## Math.sumPrecise · difficulty 3/5

There are 20 failing variants. Implement accurate summation, special values, negative zero, input validation and iterator closing; ordinary floating-point accumulation is insufficient.

## Resource-limit investigation · difficulty 2/5

There are 1,445 resource stops, including 906 under built-ins/RegExp; 1,387 stops overall exhaust the step budget. Group these by test workload and implementation cost. Diagnostic runs with larger budgets must stay separate from the unchanged-limit conformance baseline. Optimize only where evidence identifies unnecessary work; do not weaken guards or relabel limits as passes.

## Intl and non-ISO Temporal calendars · difficulty 5/5

All 6,788 `intl402` variants were skipped. Of those, 4,080 live under `intl402/Temporal`. Start by grouping that directory by calendar operations, time-zone behavior, and locale formatting. This separates calendar arithmetic from tests that need a formatter or locale data.

Trace ISO assumptions in `src/temporal/temporal-calendar.ts` and `src/temporal/temporal-calendar-parse.ts`. Use the pinned ICU4X backend in both execution lanes. Locale construction/canonicalization and ISO-to-calendar field bridges are implemented and tested, but full formatting, reverse calendar resolution and arithmetic remain. A first slice is calendar identifier handling and `Temporal.PlainDate` field conversion for one non-ISO calendar. For Intl builtins, start with locale canonicalization and negotiation shared by constructors. Enable the slice in the runner and compare `intl402/Temporal/PlainDate` and `intl402/Locale` separately.

## SharedArrayBuffer, Atomics, and agents · difficulty 5/5

The feature policy skipped 1,198 variants for shared memory or Atomics (606 and 592 respectively); agent-profile skips are counted separately. Build on the guest binary backing store. Start with shared storage and single-agent `Atomics.load`, `store`, and `add` on integer typed arrays. Check alignment, bounds, coercion order, and results for both Number and BigInt views.

Use the host boundary for agent startup, shared-buffer broadcast, and reporting. Add two-agent visibility and wait/notify tests with deadlines. Track `CanBlockIsTrue` and `CanBlockIsFalse` separately. Use `--no-feature-skips` for focused probes under `built-ins/Atomics`; the runner also checks profile flags in `tools/test262/runner-input.mjs`.
