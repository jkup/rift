import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, stat, unlink } from "node:fs/promises";
import { join } from "node:path";
import { sha256 } from "./input.mjs";
import { parseScriptDriverResult } from "./script-driver-result.mjs";

export const defaultLimits = {
    sourceUnits: 100000,
    parseDepth: 128,
    steps: 100000,
    calls: 64,
    evaluationDepth: 256,
    wallMs: 10000,
    outputBytes: 1048576,
};

export function createBinding(row, limits, moduleInputs = null) {
    if (row.variant === "module" && moduleInputs === null) {
        throw new Error("Module execution requires frozen module inputs");
    }
    let action = row.async ? "execute-async" : "execute";
    if (row.negative?.phase === "parse") {
        action = "parse-only";
    }
    const request = {
        requestVersion: 2,
        nonce: randomUUID(),
        mode: "script-observation",
        variant: row.variant,
        units: row.inputs.map((input, ordinal) => ({ ...input.unit, id: `u${ordinal}`, ordinal })),
        realms: [{ id: "test", profile: "script" }],
        limits,
        preflightId: null,
        action,
        ...(moduleInputs === null ? {} : { moduleInputsSha256: moduleInputs.sha256 }),
    };
    const { requestVersion: _version, ...binding } = request;
    return {
        ...binding,
        requestSha256: sha256(JSON.stringify(request)),
        sources: row.inputs.map((input, ordinal) => ({
            unitId: `u${ordinal}`,
            transformedText: input.text,
        })),
    };
}

// Transport failure always wins over a result file, including a valid pass
// written before a crash. Kill is forced so an unresponsive test cannot stall a worker.
export function runProcess(command, args, limits, signal) {
    return new Promise((resolve) => {
        const started = performance.now();
        const child = spawn(command, args, {
            windowsHide: true,
            stdio: ["ignore", "pipe", "pipe"],
        });
        let status = null;
        let reason = null;
        let outputBytes = 0;
        const output = [];
        const stop = (kind, detail) => {
            if (status === null) {
                status = kind;
                reason = detail;
                child.kill("SIGKILL");
            }
        };
        const abort = () => stop("cancelled", "run interrupted");
        signal?.addEventListener("abort", abort, { once: true });
        if (signal?.aborted) {
            abort();
        }
        const timer = setTimeout(
            () => stop("timeout", `${limits.wallMs}ms deadline`),
            limits.wallMs,
        );
        const capture = (chunk) => {
            const remaining = Math.max(0, limits.outputBytes - outputBytes);
            if (remaining > 0) {
                output.push(chunk.subarray(0, remaining));
            }
            outputBytes += chunk.length;
            if (outputBytes > limits.outputBytes) {
                stop("output-limit", `${outputBytes} output bytes`);
            }
        };
        child.stdout.on("data", capture);
        child.stderr.on("data", capture);
        child.on("error", (error) => stop("harness-error", error.message));
        child.on("close", (code, exitSignal) => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", abort);
            if (status === null && (code !== 0 || exitSignal !== null)) {
                status = "crash";
                reason = `exit=${code} signal=${exitSignal}`;
            }
            resolve({
                status,
                reason,
                exitCode: code,
                signal: exitSignal,
                elapsedMs: performance.now() - started,
                outputBytes,
                output: Buffer.concat(output).toString("utf8"),
            });
        });
    });
}

export function classifyResult(observation, negative, module = false) {
    const result = observation.result;
    if (observation.operation.stage !== "test") {
        return { status: "harness-error", reason: result.kind };
    }
    if (result.kind.startsWith("unsupported-")) {
        return { status: "unsupported", reason: result.capabilityCode ?? result.reasonCode };
    }
    if (result.kind === "resource-limit") {
        return { status: "resource-limit", reason: result.guardCode };
    }
    if (result.kind === "async-failure") {
        return { status: "fail", reason: result.reasonCode };
    }
    if (negative === null) {
        return {
            status: result.kind === "normal" && observation.testBodyEvaluated ? "pass" : "fail",
        };
    }
    const parseMatch =
        negative.phase === "parse" &&
        result.kind === "syntax-error" &&
        result.constructorName === negative.type &&
        observation.operation.phase === "parse";
    const runtimeMatch =
        negative.phase === "runtime" &&
        (!module || observation.operation.phase === "body") &&
        result.kind === "throw" &&
        result.constructor.outcome === "available" &&
        result.constructor.name === negative.type;
    const resolutionMatch =
        module &&
        negative.phase === "resolution" &&
        observation.operation.phase === "instantiation" &&
        result.kind === "throw" &&
        result.constructor.outcome === "available" &&
        result.constructor.name === negative.type;
    return { status: parseMatch || runtimeMatch || resolutionMatch ? "pass" : "fail" };
}

export async function executeTest(row, execution) {
    const { command, prefix = [], directory, limits, signal, moduleInputs = null } = execution;
    if (signal?.aborted) {
        return { status: "cancelled", reason: "run interrupted before launch" };
    }
    const binding = createBinding(row, limits, moduleInputs);
    const resultPath = join(directory, `${binding.nonce}.json`);
    const args = [
        ...prefix,
        moduleInputs === null ? "test262" : "test262-modules",
        binding.action,
        binding.nonce,
        binding.requestSha256,
        "-",
        resultPath,
        String(limits.steps),
        String(limits.calls),
        ...(moduleInputs === null ? [] : [binding.variant, moduleInputs.directory]),
        ...row.inputs.flatMap((input, ordinal) =>
            moduleInputs === null
                ? [`u${ordinal}`, input.unit.role, input.file]
                : [`u${ordinal}`, input.unit.role, input.unit.path, input.file],
        ),
    ];
    const transport = await runProcess(command, args, limits, signal);
    try {
        if (transport.status) {
            return transport;
        }
        if ((await stat(resultPath)).size > limits.outputBytes) {
            throw new Error("oversized driver result");
        }
        const observation = parseScriptDriverResult(
            await readFile(resultPath),
            binding,
            true,
            moduleInputs,
        );
        return {
            ...transport,
            ...classifyResult(observation, row.negative, row.variant === "module"),
            observation,
        };
    } catch (error) {
        return { ...transport, status: "harness-error", reason: error.message };
    } finally {
        await unlink(resultPath).catch((error) => {
            if (error.code !== "ENOENT") {
                throw error;
            }
        });
    }
}

export async function checkHarness(store, execution, asyncRequired = false) {
    const harness = await Promise.all([store.include("assert.js"), store.include("sta.js")]);
    const controls = [
        [
            "assert.sameValue(1, 1); assert.notSameValue(0, -0); assert.throws(TypeError, function(){throw new TypeError();});",
            null,
        ],
        ["assert(false);", { phase: "runtime", type: "Test262Error" }],
        ["assert.sameValue(0, -0);", { phase: "runtime", type: "Test262Error" }],
        ["assert.throws(TypeError, function(){});", { phase: "runtime", type: "Test262Error" }],
        [
            "assert.throws(TypeError, function(){throw new RangeError();});",
            { phase: "runtime", type: "Test262Error" },
        ],
    ];
    const results = [];
    for (const variant of ["non-strict", "strict"]) {
        for (const [source, negative] of controls) {
            const test = await store.snapshot(
                Buffer.from(source),
                "test/runner-control.js",
                "test",
                variant,
            );
            const result = await executeTest(
                { variant, negative, inputs: [...harness, test] },
                execution,
            );
            results.push({ variant, source, ...result });
        }
    }
    if (asyncRequired) {
        results.push(...(await checkAsyncHarness(store, execution, harness)));
    }
    return results;
}

async function checkAsyncHarness(store, execution, harness) {
    const completion = await store.include("doneprintHandle.js");
    const controls = [
        ["Promise.resolve().then($DONE);", "pass", null],
        ["$DONE(new Test262Error('control'));", "fail", "reported-failure"],
        ["$DONE(); Promise.resolve().then($DONE);", "fail", "duplicate-completion"],
        ["Promise.resolve();", "fail", "missing-completion"],
        [
            "$DONE(); Promise.resolve().then(function(){ $DONE('late'); });",
            "fail",
            "reported-failure",
        ],
    ];
    const results = [];
    for (const variant of ["non-strict", "strict"]) {
        for (const [source, expectedStatus, expectedReason] of controls) {
            const test = await store.snapshot(
                Buffer.from(source),
                "test/runner-async-control.js",
                "test",
                variant,
            );
            const result = await executeTest(
                { variant, async: true, negative: null, inputs: [...harness, completion, test] },
                execution,
            );
            const passed =
                result.status === expectedStatus && (result.reason ?? null) === expectedReason;
            results.push({
                variant,
                source,
                expectedStatus,
                expectedReason,
                actual: result,
                status: passed ? "pass" : "harness-error",
            });
        }
    }
    return results;
}
