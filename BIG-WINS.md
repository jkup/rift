# Big wins for Test262

When you finish and verify an item, delete its section from this file. When you finish the last item, delete `BIG-WINS.md` itself.

The [current full native report](docs/test262.md) passed **92,459 of 103,352 variants (89.46%) on 2026-12-06**, including skips in the denominator. This adds 664 passes over revision `9535b845` with zero pass regressions. The small API additions and [resource-limit investigation](docs/test262-resource-limits.md) are complete. Script, RegExp and standard module work is integrated. ICU4X foundation work is committed but is not yet enabled in the guest Intl or non-ISO Temporal APIs.

Counts below come from that full run and identify observed blockers, not guaranteed gains. Proposal APIs are included in this corpus; completing this backlog does not establish conformance to a particular ECMAScript edition. Keep the same corpus revision, feature policy and execution limits for comparisons. Complete and verify each unit before moving to the next.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [compiler contract](docs/compiler-contract.md) before implementation. For each item, capture a focused before-and-after run with `npm run test262 -- --filter <path-fragment>`, using the same corpus and execution limits. The [runner guide](tools/test262/README.md) explains setup, skip policy, and result categories. Report newly passing variants and remaining blockers in the PR.

## Intl and non-ISO Temporal calendars · difficulty 5/5

All 6,788 `intl402` variants were skipped. Of those, 4,080 live under `intl402/Temporal`. Start by grouping that directory by calendar operations, time-zone behavior, and locale formatting. This separates calendar arithmetic from tests that need a formatter or locale data.

Trace ISO assumptions in `src/temporal/temporal-calendar.ts` and `src/temporal/temporal-calendar-parse.ts`. Use the pinned ICU4X backend in both execution lanes. Locale construction/canonicalization and ISO-to-calendar field bridges are implemented and tested, but full formatting, reverse calendar resolution and arithmetic remain. A first slice is calendar identifier handling and `Temporal.PlainDate` field conversion for one non-ISO calendar. For Intl builtins, start with locale canonicalization and negotiation shared by constructors. Enable the slice in the runner and compare `intl402/Temporal/PlainDate` and `intl402/Locale` separately.

## Multiple agents and timers · difficulty 5/5

Rift supports shared storage and single-agent Atomics for Number and BigInt views. The runner now attempts shared-memory and `CanBlockIsFalse` variants. The 1,198 feature skips in the December 6 report predate this change.

Use the host boundary for agent startup, shared-buffer broadcast, reporting and timers. Add two-agent visibility and wait/notify tests with deadlines. Exercise the race between notification and a finite `waitAsync` timeout. Track `CanBlockIsTrue` and `$262.agent` skips separately in `tools/test262/runner-input.mjs`.
