# Big wins for Test262

When you finish and verify an item, delete its section from this file. When you finish the last item, delete `BIG-WINS.md` itself.

The [current full native report](docs/test262.md) records **93,898 / 103,352 variants (90.85%)** on 2026-12-25, including skips in the denominator. Rift supports single-agent Atomics. The optional [ICU4X profile](tools/test262/README.md#optional-locale-profile) supports guest locale APIs. Temporal still uses ISO calendars.

Counts below come from that full run and identify observed blockers, not guaranteed gains. Proposal APIs are included in this corpus; completing this backlog does not establish conformance to a particular ECMAScript edition. Keep the same corpus revision, feature policy and execution limits for comparisons. Complete and verify each unit before moving to the next.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [compiler contract](docs/compiler-contract.md) before implementation. For each item, capture a focused before-and-after run with `npm run test262 -- --filter <path-fragment>`, using the same corpus and execution limits. The [runner guide](tools/test262/README.md) explains setup, skip policy, and result categories. Report newly passing variants and remaining blockers in the PR.

## Intl and non-ISO Temporal calendars · difficulty 5/5

The default profile skips all 6,788 `intl402` variants. Of those, 4,080 live under `intl402/Temporal`. Start by grouping that directory by calendar operations, time-zone behavior, and locale formatting. This separates calendar arithmetic from tests that need a formatter or locale data.

Trace ISO assumptions in `src/temporal/temporal-calendar.ts` and `src/temporal/temporal-calendar-parse.ts`. Use the pinned ICU4X backend in both execution lanes. Locale construction/canonicalization and ISO-to-calendar field bridges are implemented and tested, but full formatting, reverse calendar resolution and arithmetic remain. A first slice is calendar identifier handling and `Temporal.PlainDate` field conversion for one non-ISO calendar. The optional `--intl-locale` profile enables both `Intl.getCanonicalLocales` and `Intl.Locale`, including its seven information methods. Reuse locale canonicalization when adding negotiation for `Intl.NumberFormat` and `Intl.Collator`. Compare the locale suites separately from `intl402/Temporal/PlainDate`.

## Multiple agents and timers · difficulty 5/5

Rift supports shared storage and single-agent Atomics for Number and BigInt views. The runner now attempts shared-memory and `CanBlockIsFalse` variants. The 1,198 feature skips in the December 6 report predate this change.

Use the host boundary for agent startup, shared-buffer broadcast, reporting and timers. Add two-agent visibility and wait/notify tests with deadlines. Exercise the race between notification and a finite `waitAsync` timeout. Track `CanBlockIsTrue` and `$262.agent` skips separately in `tools/test262/runner-input.mjs`.
