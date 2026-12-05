# Big wins for Test262

When you finish and verify an item, delete its section from this file. When you finish the last item, delete `BIG-WINS.md` itself.

The [current full native report](docs/test262.md) passed **84,214 of 103,352 variants (81.48%) on 2026-12-05**, including skips in the denominator. Async completion, binary APIs, the supported Test262 realm/buffer services and Proxy are implemented and removed from this backlog. Unlabelled counts below retain the December 4 baseline; newer focused results are identified explicitly. The order retains the original planning priorities; it is not a measured ranking of remaining gains. Difficulty is an estimate from 1 (small, isolated change) to 5 (subsystem work). Earlier percentage-gain estimates have been removed because they have not been re-estimated against the new feature set. Use the same corpus revision and denominator to measure actual gains; overlapping dependencies cannot be added as independent gains.

Read [CONTRIBUTING.md](CONTRIBUTING.md) and the [compiler contract](docs/compiler-contract.md) before implementation. For each item, capture a focused before-and-after run with `npm run test262 -- --filter <path-fragment>`, using the same corpus and execution limits. The [runner guide](tools/test262/README.md) explains setup, skip policy, and result categories. Report newly passing variants and remaining blockers in the PR.

## Intl and non-ISO Temporal calendars · difficulty 5/5

All 6,788 `intl402` variants were skipped. Of those, 4,080 live under `intl402/Temporal`. Start by grouping that directory by calendar operations, time-zone behavior, and locale formatting. This separates calendar arithmetic from tests that need a formatter or locale data.

Trace ISO assumptions in `src/temporal/temporal-calendar.ts` and `src/temporal/temporal-calendar-parse.ts`. Choose a source of locale and calendar data usable in both execution lanes. A first slice is calendar identifier handling and `Temporal.PlainDate` field conversion for one non-ISO calendar. For Intl builtins, start with locale canonicalization and negotiation shared by constructors. Enable the slice in the runner and compare `intl402/Temporal/PlainDate` and `intl402/Locale` separately.

## Parser early errors · difficulty 4/5

The December 4 full run classified 5,002 parse-negative variants as unsupported; the December 5 parser milestone leaves 4,280. That includes grammar Rift cannot yet distinguish from an early error; it is not a count of immediately recoverable passes. A newer `assignmenttargettype` selection, including Annex B and dynamic-import syntax tests, passes 602 of 668 variants after call-target certification and sloppy-mode runtime support, including for-in/of heads (up from 575, no pass regressions). Restricted binding identifiers and lexical declaration conflicts receive certified errors where the full grammar is understood. Sloppy call targets evaluate the call before throwing ReferenceError, including suspended generator/async calls and iterator closing. Strict calls, tagged templates and logical call assignments receive certified early errors. Continue with remaining class-body and grammar rules.

Escaped reserved identifier references, forbidden object shorthand, reserved labels and bounded contextual `await`/`yield` reference errors now receive certified errors after complete-source parsing. A focused native run of `language/reserved-words` improved from 28/53 to 52/53 variants, with only one skip remaining, using the same selection and limits. Invalid or duplicate class constructors, forbidden class element names and invalid class accessor parameter lists are also certified. The class and contextual-identifier slices improved `language/statements/class` from 7,801/8,770 to 7,941/8,770 with no pass regressions. Duplicate formals, non-simple parameter lists with an own strict directive, and invalid object accessor arity now receive certified errors after full-source auditing. Simple duplicate parameters in sloppy generator functions execute correctly. The focused `params` selection improved from 548/942 to 614/942 with no pass regressions. Invalid break/continue targets, duplicate labels, duplicate switch defaults and invalid throw statements now receive certified control-flow errors. The focused `statements/continue` selection improved from 22/48 to 48/48 with no pass regressions. Declaration placement now covers classes, generators, async generators, lexical patterns and strict conditional/labelled functions, preserving valid sloppy Annex B forms. The focused `decl-` selection improved from 1,663/1,948 to 1,728/1,948 with no pass regressions. Mixed nullish/logical expressions, unary exponentiation bases, duplicate prototype setters, object-only cover initializers and strict identifier deletes now receive certified expression errors. The `language/expressions/coalesce` selection improved from 36/48 to 44/48, leaving two skips and two resource limits, with no pass regressions. Remaining class-body and broader grammar rules still need work.

Pick one grammar rule. Pair a test that must throw a parse-phase `SyntaxError` with a nearby valid script, including strict and sloppy cases where the rule differs. Trace the rejection through `src/script-record.ts`, `src/host/script-observation.ts`, and the runner verdict. Preserve the unsupported result for grammar Rift cannot yet distinguish. Verify that a parse-negative test body never executes.

## ES modules and dynamic import · difficulty 5/5

The current run has 843 module-profile skips. Of 1,900 dynamic-import variants, 1,862 are unsupported and 38 are skipped; 0 pass. Some dynamic imports occur in ordinary scripts. The runner's async completion support can now measure their promise settlement.

Start alongside the script records in `src/script-record.ts` with a distinct Module parse goal. Use a two-file fixture to drive host resolution, linking, and evaluation. Import a mutable binding and verify that the importer sees updates. Extend to cycles, namespaces, resolution errors, `import()` promise settlement, and top-level await. Keep fixture loading in the host. Compare `language/module-code` and `language/expressions/dynamic-import`, preserving the expected error phase.

## SharedArrayBuffer, Atomics, and agents · difficulty 5/5

The feature policy skipped 1,198 variants for shared memory or Atomics (606 and 592 respectively); agent-profile skips are counted separately. Build on the guest binary backing store. Start with shared storage and single-agent `Atomics.load`, `store`, and `add` on integer typed arrays. Check alignment, bounds, coercion order, and results for both Number and BigInt views.

Use the host boundary for agent startup, shared-buffer broadcast, and reporting. Add two-agent visibility and wait/notify tests with deadlines. Track `CanBlockIsTrue` and `CanBlockIsFalse` separately. Use `--no-feature-skips` for focused probes under `built-ins/Atomics`; the runner also checks profile flags in `tools/test262/runner-input.mjs`.

## RegExp Unicode sets and execution limits · difficulty 4/5

The RegExp bucket recorded 358 unsupported variants and 894 resource stops. Start with `built-ins/RegExp/unicodeSets`. Extend the grammar and pattern representation in `src/regexp/regexp-pattern.ts` and `src/regexp/regexp-pattern-types.ts` for the `v` flag, including intersection, subtraction, and properties of strings. Test both accepted patterns and syntax errors.

For resource stops, inspect the reported limit and reproduce a representative case before changing the matcher. Distinguish guest harness loops exhausting their step budget from expensive work in `src/regexp/regexp-matcher.ts`. Re-run with the original budgets and verify that existing `u`-mode behavior still passes.
