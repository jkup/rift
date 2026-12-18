# Running and testing Rift

Follow the [quick start](../README.md#try-rift) to clone the repository.
With Node 24 or later, run from the repository root:

```sh
npm ci
npm run build:node
npm start -- examples/counter.js
npm start -- -e "console.log(6 * 7);"
```

The counter prints `total 36`, `next 14`, and `same object true` on separate lines.
The inline program prints `42`. Use `npm start -- --help` to see CLI help.
`npm start` runs the emitted Node build; rebuild after changing Rift's TypeScript
source. You can also invoke `node build/node/src/cli.js` directly with the same
arguments, without npm's command banner.

## Native builds (optional)

For downloadable packages and checksum verification, see
[native releases](native-releases.md). To build from source, continue below.

Prepare the [patched compiler](../toolchain/scriptc/README.md) and put Zig 0.16.0
on PATH. `npm ci` does not install either. Native builds and compiler probes check
the selected Zig version before compiling; if the check fails, follow the setup
guide's PATH instructions in your current terminal. Then run:

```sh
npm run build:native
./build/native/rift examples/counter.js
```

On Windows use `.\build\native\rift.exe`. The build compiles the CLI and all
native test drivers. It uses two workers; `RIFT_NATIVE_JOBS` sets another positive
worker count. Reports are written to `build/native-build-results.json`.

## CLI

Use a filename or `-e SOURCE`. A leading `--time-zone America/New_York` or
`--time-zone +05:30` selects the Date timezone. UTC is the default, independent
of the host timezone. Named-zone gaps move forward; overlaps use the earlier
instant. Invalid options fail before reading or executing the script.
Use `--help` or `-h` to print usage and examples. Unknown options are invalid
invocations; prefix a filename beginning with `-` with `./` to read it as a file.

| Exit | Meaning |
| --- | --- |
| 0 | Success |
| 1 | Guest runtime failure or uncaught throw |
| 2 | Parse failure, including source or syntax limits |
| 64 | Invalid invocation |
| 66 | Unreadable source file |
| 70 | Unexpected host or implementation fault |

Diagnostics include the filename and one-based line and UTF-16 column.

## Embedding

For a TypeScript host inside this checkout, import the current API from `src/script.ts`
(use a relative `.js` import as below). External Node hosts can import the emitted
`build/node/src/script.js` after building. The API is experimental.

```ts
import {
    createScriptRealm,
    prepareBoundedScript,
    createScriptSession,
    evaluateScript,
    drainScriptJobs,
} from "./src/script.js";

const realm = createScriptRealm((line: string) => console.log(line));
const prepared = prepareBoundedScript(
    { id: "example.js", text: "Promise.resolve(42).then(value => console.log(value));" },
    realm,
);
if (prepared.kind !== "ready") {
    throw new Error("Script preparation failed: " + prepared.kind);
}
const session = createScriptSession({ maxSteps: 100000, maxCalls: 64 });
const result = evaluateScript(session, prepared.record);
if (result.completion.type === "throw") {
    console.error(result.completion.diagnostic);
}
// Run queued jobs even after a guest throw, as the CLI does.
const jobs = drainScriptJobs(session);
for (const failure of jobs.failures) {
    console.error(failure.completion.diagnostic);
}
```

A Realm owns guest globals and builtins. A session tracks execution and its shared
budget; reuse both to run successive scripts in the same guest world. Use a fresh
Realm and session for an independent run. Preparation returns an opaque executable
record or a rejection; guest throws are completion records, not host exceptions.
Job failures and resource stops must be checked as well as the script's completion.
The older `interpreter.ts` and `evaluator.ts` interfaces serve legacy regression
tests and are not the starting point for new hosts.

### Modules

Module preparation and graph evaluation are available from `src/module-record.ts`.
The host supplies resolution and source reads through `ModuleSourceHost`; the
semantic core performs no filesystem or network I/O. For example, an in-memory
host can load two modules with shared live bindings:

```ts
import { createScriptRealm, createScriptSession, drainScriptJobs } from "./src/script.js";
import { prepareModule, evaluateModuleGraph } from "./src/module-record.js";
import { ModuleSourceHost } from "./src/host/module-source-host.js";
import type { ModuleRequest } from "./src/module-syntax.js";

const files = new Map([
    ["main.mjs", "import {value, next} from './counter.mjs'; next(); console.log(value);"],
    ["counter.mjs", "export let value=1; export function next(){value++;}"],
]);
const realm = createScriptRealm((line: string) => console.log(line));
new ModuleSourceHost(
    realm,
    (_referrer: string, request: ModuleRequest): string | null =>
        request.specifier.startsWith("./") ? request.specifier.slice(2) : null,
    (id: string): string | null => files.get(id) ?? null,
).install();
const prepared = prepareModule({ id: "main.mjs", text: files.get("main.mjs")! }, realm);
if (prepared.kind !== "ready") {
    throw new Error("Module preparation failed: " + prepared.kind);
}
const root = realm.modules.registerSource("main.mjs", prepared.record);
const session = createScriptSession();
const result = evaluateModuleGraph(session, root); // Prints 2.
const jobs = drainScriptJobs(session);
if (result.completion.type === "throw" || jobs.fatal || jobs.failures.length !== 0) {
    throw new Error("Module execution failed");
}
```

This example's resolver handles a flat in-memory directory. A filesystem host
must canonicalize paths and define its own loading boundaries. Reuse a Realm to
share module identity; separate Realms have separate caches. The source host
requires `type: "json"` for `.json` files and accepts `type: "text"` for any file.
Text imports expose the supplied string without parsing or executing it.

Graphs with top-level await can remain pending when evaluation returns. Drain
jobs, then use `inspectModuleEvaluation` from `src/script-throw-inspection.ts` to
observe settlement without running the module again; `null` means still pending.
Check the returned completion for rejection. `evaluateModuleObserved` from the
same module retains dependency source locations for hosts that inspect throws.

## Validation

The normal contributor checks are in [CONTRIBUTING.md](../CONTRIBUTING.md).
For native or toolchain work, also use:

```sh
npm run test:compiler
npm run test:guest:native
```

`test:guest:node` and `test:guest:native` build their respective lane before
running it. Each case checks expected output, exit status and relevant error
details. Reports go to `build/guest-{node,native}-results.json`. Unsupported-input
tests check rejection; they do not establish support for those features.

The broader tooling suite requires built Node and native drivers and a small
pinned Test262 selection:

```sh
node tools/test262/prepare-corpus.mjs
npm run test:test262
npm run test:observations
npm run test:observations:script
```

The Script observation suite reports each host, input and control separately.
Append `-- node` or `-- native` to run one host. Both inputs run against 43
frozen controls and three additional rejection cases. The Node-only command
requires just `npm run build:node`. The native lane uses `script-observation`
and `script-observation-driver`. Each run writes its results and child evidence
under `build/test262-tests` by default.

Preparation verifies upstream Git blob hashes. Pass an existing Test262 checkout
for offline preparation. `RIFT_TEST262_ROOT` overrides `build/test262-corpus`;
`RIFT_TEST_OUTPUT_ROOT` overrides scratch output under `build/test262-tests`.

For corpus execution, use `npm run test262`; see the
[Test262 guide](../tools/test262/README.md). Keep passes, failures, skips,
unsupported cases, resource limits, crashes and harness errors separate.
A focused run is not a full conformance result.
