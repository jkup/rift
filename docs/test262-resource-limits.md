# Test262 resource-limit investigation (2026-12-06)

The unchanged-limit baseline at Rift revision `9535b845` has **1,445 resource
stops**. Increasing only the diagnostic step budget from 100,000 to 1,000,000
allows 332 of those variants to pass; 1,113 still stop at a resource guard.
There are no semantic failures or crashes in that diagnostic selection.
These results are **not** added to the [conformance score](test262.md).

The [machine-readable evidence](data/test262-resource-limits-summary.json) records
the baseline revision, corpus revision, limits, report hashes, driver hashes,
input-snapshot hashes, area counts and diagnostic outcomes. Raw reports remain
local; their paths are recorded in that summary.

## What exhausts the baseline guards

| Guard | Variants |
| --- | ---: |
| Steps | 1,387 |
| Calls | 25 |
| Source units | 18 |
| Evaluation depth | 11 |
| Parse depth | 4 |

The largest areas are RegExp (906), TypedArray (148), staging/sm (131), Array
(44), decodeURI (32) and decodeURIComponent (32). At one million steps, 138
TypedArray variants, 66 staging/sm variants, 30 Array variants and all 18 Temporal
variants from this selection pass. All 58 non-step limits remain unchanged;
1,055 variants still exhaust the larger step budget.

Of the 906 RegExp stops, 884 are property-escape tests. Mapping each observation's
source-unit identifier back to its selection record locates **852 stops at lines
22–24 of `harness/regExpUtils.js`**, inside `buildString`'s code-point loop.
Another 20 stop at lines 17 or 29 of that helper, 22 at line 52, two in
`assert.js`, and ten in test bodies. The dominant recorded stop sites are therefore
Unicode input construction. They do not establish pathological matcher behavior
or show that no earlier matching occurred in the same test.

As a representative end-to-end probe, both variants of
`built-ins/RegExp/property-escapes/generated/ASCII.js` pass with 100 million steps
and a 60-second deadline. Each takes approximately 24 seconds in this run. This
supports a workload-budget explanation for that test; it does not prove that the
other 904 RegExp variants would pass or provide a performance benchmark.

## Joint-iterator tests added by the API implementation

Implementing `Iterator.zip` and `Iterator.zipKeyed` lets twelve previously failing
variants reach resource guards in their `basic-shortest`, `basic-longest` and
`basic-strict` tests. The focused native Iterator run records 1,356 passes and
twelve resource limits, with no failures.

| Diagnostic selection | Step budget | Deadline | Pass | Resource limit |
| --- | ---: | ---: | ---: | ---: |
| All twelve variants | 1,000,000 | 10 seconds | 4 | 8 |
| All twelve variants | 10,000,000 | 10 seconds | 10 | 2 |
| Two remaining `zipKeyed/basic-longest` variants | 100,000,000 | 60 seconds | 2 | 0 |

Thus all twelve have a passing larger-budget observation. Their combinatorial
test workloads remain resource-limited under the published 100,000-step profile.
The diagnostic subsets overlap and must not be summed as independent coverage.

## Method and follow-up

For current native reports, the [step diagnostic command](../tools/test262/README.md#investigate-step-limits)
replays just the step-limited variants with a larger budget. It preserves the
original wall deadline and leaves non-step limits out of the replay. The older
experiments below also included other guards and two longer deadlines.

The probes reuse each original run's native executable and immutable corpus
snapshot. Variant identities and root-source hashes are checked against the
original selection, and the module-input manifest hash matches. The runner's
`inputStore`, `checkHarness` and `executeTest` functions prepare and execute the
selected resource-limit records with eight workers. Harness controls pass before
execution. Only the stated step budget and, for the two small final probes, wall
deadline change; all other guards and expected-result assertions are preserved.

No execution guards, feature policy, corpus bytes or conformance classifications
were changed. This audit identifies expensive guest workloads but does not isolate
an unnecessary implementation cost that justifies a semantic-core optimization.
The next performance investigation should profile `buildString` and its array,
`String.fromCodePoint.apply`, and string-concatenation costs, separating those from
matcher execution. Keep any long-running workload profile separate from the
standard conformance run. Call, source and depth guards require their own analysis;
a larger step budget cannot resolve them.
