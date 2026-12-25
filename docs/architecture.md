# Architecture and supported JavaScript

Rift is a JavaScript interpreter written in TypeScript. It parses source into a
syntax tree and walks that tree to execute it. The same implementation runs on
Node or compiles to a native executable with ScriptC. Readability comes first;
simpler code must still preserve JavaScript's behavior and evaluation order.

## Where to start reading

| File | Responsibility |
| --- | --- |
| `src/cli.ts` | File input, console output, exit codes and a fresh Realm for each run. |
| `src/script.ts` | Current host API: create a Script Realm, prepare source, execute and drain jobs. |
| `src/lexer.ts`, `src/parser.ts`, `src/syntax.ts` | Tokens, grammar and syntax trees. |
| `src/script-record.ts` | Parse and check a script before execution. |
| `src/script-execution.ts` | Create a session and evaluate a prepared script. |
| `src/module-record.ts`, `src/module-linker.ts`, `src/module-evaluation.ts` | Prepare Module code, resolve live bindings, link cycles and evaluate graphs with top-level await. |
| `src/module-defer.ts`, `src/import-defer.ts`, `src/module-namespace.ts` | Find asynchronous dependencies, await them for dynamic imports and trigger deferred evaluation on namespace access. |
| `src/builtins/shadow-realm.ts`, `src/shadow-realm-value.ts` | Evaluate isolated guest source and wrap callable values across Realm boundaries. |
| `src/module-source.ts` | Per-Realm abstract module source intrinsics and host-provided source objects. |
| `src/host/module-source-host.ts` | Host-supplied resolution and reads for JavaScript, JSON, text and byte modules. |
| `src/script-execution-internal.ts` | Declarations, function creation and evaluation. |
| `src/script-function-bindings.ts` | Set up parameters, arguments, variables and body scopes in declaration order. |
| `src/script-associations.ts` | Validate parser/declaration identities before retaining executable state. |
| `src/class-evaluation.ts` | Validate inheritance, bind private names and define class fields. Ordinary and suspended classes share one ordered element walk in the engine. |
| `src/suspending-syntax.ts` | Decide whether a syntax node can suspend during evaluation. The parser and evaluator share these checks. |
| `src/script-continuation.ts`, `src/generator-expression.ts` | Suspended generator and async execution frames, including the next expression to evaluate. |
| `src/generator-literal-expression.ts` | Schedule array, object and template evaluation across suspension. The engine binds object methods to their home object. |
| `src/generator-reference-expression.ts`, `src/generator-chain-expression.ts`, `src/generator-value-expression.ts` | Resume property operations, optional chains and value operators across `yield` and `await`. |
| `src/assignment.ts` | Share compound reads, logical short-circuiting and writes. Keep the resolved reference across right-hand evaluation. |
| `src/evaluation-reference.ts` | Read, write, update and delete references in ordinary and suspended expressions. |
| `src/host/` | Observation drivers, conformance controls and wire serialization for host tooling. |
| `src/script-environment.ts`, `src/global-environment.ts` | Bindings and scope lookup. |
| `src/realm.ts`, `src/runtime.ts`, `src/builtins/` | Guest values, objects and built-in operations. |
| `src/array-like.ts`, `src/builtins/array-range.ts` | Read sparse elements and compute ranges for array methods in guest-observable order. |
| `src/binary-buffer.ts`, `src/binary-elements.ts`, `src/typed-array-object.ts` | Guest buffer storage, view bounds, numeric byte conversions and integer-indexed properties. |
| `src/builtins/atomics.ts`, `src/atomic-waiters.ts` | Integer atomic operations and FIFO wait queues keyed by shared buffer and byte offset. |
| `src/temporal/`, `src/builtins/temporal/` | ISO calendar arithmetic, Temporal objects and guest-facing methods. |
| `src/regexp/`, `src/builtins/regexp/` | Pattern types, parsing, matching and guest-facing RegExp methods. |
| `src/time-zone/` | Zone lookup, local-time resolution, recurrence rules and generated IANA tables. |
| `src/unicode/` | Generated identifier, property and case-fold tables. |

See `docs/data/` and the [ICU4X guide](../toolchain/icu4x/README.md) for
data provenance and licenses. Only the listed Unicode and IANA tables have
formatting exclusions. Locale tables under `src/intl/` use the regular checks.
Regenerate data with the scripts under `tools/`.

Mutable guest state belongs to a Realm. Guest throw, return, break and continue
use completion records. Host exceptions indicate an implementation fault. I/O
stays in host entry points; guest execution never uses host eval, Function or vm.

Property access and conversion can call guest getters or functions. Operations
share an execution budget and must preserve the order of those effects.
Generators keep explicit suspended state. Promise reactions run at Rift's host
checkpoints, not on the host JavaScript engine's promise queue.

The engine charges each statement once before dispatch. Suspended statements
use explicit frames in `src/script-continuation.ts`. A resume consumes its
input once, then advances the active loop, switch, iterator or statement list.
A pending return or throw stays on the cleanup frame while a finalizer yields.
The engine restores the caller’s Realm, depth and frame on exit.

For a function call, `ExecutionEngine` installs the callee's frame and restores
the caller on exit. `ExecutableScript` validates the function and owns the
private activation key. It starts the activation, creates hoisted functions
and publishes the body environment only after setup succeeds.

`prepareFunctionBindings` creates parameter bindings, initializes `arguments`
and processes parameters from left to right. It uses the engine's callbacks
for default expressions and destructuring. When a default expression creates
a closure, that closure keeps the parameter scope even if the body declares
a variable with the same name. Hoisted functions capture the body scope.
Keep the activation key inside the record and preserve the compiler's
mutable-array identity constraints when changing these boundaries.

New hosts and CLI features use `script.ts`; see the [embedding example](usage.md#embedding).
The `legacy` and `script` profiles select Rift execution paths, not JavaScript
language versions. `new Realm(output)` retains the legacy default for older
callers; `createScriptRealm(output)` selects the current path explicitly.
The older `interpreter.ts`, `evaluator.ts` and observation path remain for earlier tests.
Observation implementation lives under `src/host/`; a compatibility serializer
re-export remains at `src/script-observation-json.ts` for a pinned historical fixture.
For a small builtin, read
`src/builtins/array-mutation.ts` and `test/array-mutation.ts`.

## Supported features and limits

Rift implements the areas below, with incomplete ECMAScript conformance. See the
[Test262 results by API and language area](test262.md) for measured passes and gaps.
“Implemented” describes available functionality, not a claim that every test passes.
This table describes the current source. Older release packages retain the
capabilities of their recorded revisions.

| Area | Availability | Scope and limits |
| --- | --- | --- |
| Scripts and functions | Implemented | Strict/sloppy scripts, lexical scopes, loops, exceptions, destructuring, spread, optional chaining, closures, bounded eval and Function construction. |
| Classes | Implemented | Inheritance, private fields/methods, static blocks, super and new.target. |
| Generators and async | Implemented within scope | Generators, async functions, async generators and for-await-of. The corpus runner supports Test262 async completion and bounded guest job draining; agents remain unavailable. |
| Core builtins | Implemented | Objects, arrays, Number, BigInt, strings, symbols, Map, Set (including algebra and relationship methods), iterators, JSON (including rawJSON/isRawJSON and reviver source context) and Reflect. |
| Proxy | Implemented within scope | All essential traps, revocation, target invariants, receiver forwarding, callable/constructible targets and array branding. Forwarding shares the execution depth budget. |
| Iterator helpers | Implemented within scope | Public Iterator, Iterator.from, concat, zip and zipKeyed, lazy map/filter/flatMap/take/drop/chunks/windows and eager toArray, forEach, some, every, find, reduce, includes and join. Iterator disposal and shortest/longest/strict zip modes are implemented; large test matrices can exhaust the execution budget. |
| Error objects | Implemented | Standard error constructors, AggregateError, SuppressedError and the stack accessor. Stack strings retain the intrinsic error type and guest creation line/column; they do not currently include full caller chains, source filenames or async ancestry. |
| Explicit resource management | Implemented within scope | using and await using declarations, DisposableStack and AsyncDisposableStack, including suppressed errors and asynchronous disposal. |
| Date and Temporal | Implemented within scope | Date defaults to UTC with selectable pinned IANA zones; Temporal supports ISO-calendar operations. |
| RegExp | Implemented within scope | Unicode and Unicode-set modes, character and string properties, set operations, backreferences, lookaround, scoped modifiers, RegExp.escape and legacy compile/static accessors. Large quantifiers use counted loops; parsing and backtracking remain budgeted. |
| WeakMap and WeakSet | Partial | Separate typed weak maps preserve object and non-registered symbol identity. Registered symbols are rejected as keys. |
| Typed arrays, ArrayBuffer and DataView | Implemented within scope | Fixed, resizable and immutable buffers, transfer and detachment, shared views, all twelve Number and BigInt element types (including Float16), indexed properties and typed-array methods. Uint8Array supports base64 and hex encoding. Allocations and bulk operations consume the execution budget. |
| Shared memory and Atomics | Single agent | Fixed and growable SharedArrayBuffers, integer atomic operations and notification across Realms. The agent cannot block. `waitAsync` handles immediate results and indefinite waits. Pending finite waits require a host timer and report an unsupported operation. |
| Modules | Implemented within scope | Static, dynamic, deferred and source-phase imports, live bindings, cycles, namespaces, import.meta and top-level await. [Embedding hosts](usage.md#modules) supply resolution and reads for JavaScript, JSON, text and bytes. Source-phase requests require a host-provided source object. The CLI selects Script code. The embedding API and Test262 host support Module code. |
| ShadowRealm | Implemented within scope | Each child has its own globals, intrinsics and module cache. Wrapped callables and primitives can cross the boundary. Evaluation draws on the same execution budget. |
| Intl | Opt-in | The ICU4X Test262 profile installs Locale and getCanonicalLocales. Ordinary Realms have no Intl namespace. |
| WeakRef and FinalizationRegistry | Unsupported | Explicit feature skips in the corpus runner. |
| Browser and Node host APIs | Unavailable to guests | No DOM, browser event loop, filesystem, network or Node API. |

Source size, recursion, execution steps and some operations have explicit limits.
An unsupported operation or resource stop is distinct from a guest exception.

## Number formatting

For explicit precision, `src/number-format.ts` rounds the exact binary64 ratio
once. Decimal powers such as `1e-21` can represent a value just below the
written power. The pinned compiler can miss a significant digit if it starts
with the exponent of that shortest spelling. Rift corrects the exponent by
exact comparison, rounds ties away from zero, then chooses fixed or exponential
notation after any carry. This applies to `toPrecision` and `toExponential`
with explicit digits. Shortest formatting and `toFixed` retain their own paths.

The nondecimal formatter uses exact BigInt remainder and half-gap arithmetic,
based on Burger and Dybvig's [floating-point printing work](https://doi.org/10.1145/231379.231397).
It selects the shortest round-tripping representation, then the closest candidate,
using even whole-significand parity for ties. Candidate selection considers
adjacent radix exponents; the parity of the final digit is insufficient in odd
bases. The independent oracle and frozen inputs are tested by
`tools/test-number-radix.mjs`. The implementation was derived from the algorithm;
no paper listing or third-party engine code was copied.
