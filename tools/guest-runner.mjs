import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { guestDriverExpectations } from "./guest-driver-expectations.mjs";
import { scriptHostCases } from "./script-host-cases.mjs";
import { selectNativeEntries } from "./native-entry-manifest.mjs";
import { runNativeCommandSync } from "./native-build-runner.mjs";

export function selectGuestDrivers(names) {
    const drivers = new Set([
        "rift",
        "realms",
        "script-realm-bootstrap",
        ...Object.keys(guestDriverExpectations),
        ...scriptHostCases.map(({ driver }) => driver),
    ]);
    if (names.length === 0) {
        return drivers;
    }
    for (const [, name] of selectNativeEntries(names)) {
        if (!drivers.has(name)) {
            throw new Error("No guest tests for native entry: " + name);
        }
    }
    return new Set(names);
}

export function prepareGuestRun(root, lane, args) {
    if (!["node", "native"].includes(lane)) {
        throw new Error("usage: run-guests.mjs node|native [--build] [driver ...]");
    }
    const build = lane === "native" && args[0] === "--build";
    const names = build ? args.slice(1) : args;
    const drivers = selectGuestDrivers(names);
    if (build) {
        // Pass the same explicit selection to both phases. With no arguments the
        // full native build still includes the standalone tooling drivers.
        const result = spawnSync(
            process.execPath,
            [join(root, "tools/build-native.mjs"), ...names],
            {
                cwd: root,
                stdio: "inherit",
            },
        );
        if (result.error) {
            throw result.error;
        }
        if (result.status !== 0 || result.signal) {
            throw new Error("Native build failed. Guest execution cancelled.");
        }
    }
    const focused = names.length > 0;
    const report = `guest-${lane}${focused ? "-focused" : ""}-results.json`;
    return { drivers, focused, report };
}

function matchesExpectedError(stderr, name, expected) {
    if (expected.error) {
        return stderr === name + ":" + expected.error + "\n";
    }
    if (expected.errorPattern) {
        const pattern =
            "^" + name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ":" + expected.errorPattern + "\n$";
        return new RegExp(pattern).test(stderr);
    }
    if (expected.errorContains) {
        return stderr.includes(expected.errorContains);
    }
    return stderr === (expected.stderr ?? "");
}

export function runGuestCase(root, name, executable, args, expected) {
    const r = runNativeCommandSync(executable, args, {
        cwd: root,
        encoding: "utf8",
        timeout: expected.timeoutMs ?? 10000,
    });
    const stdout = (r.stdout ?? "").replaceAll("\r\n", "\n");
    const stderr = (r.stderr ?? "").replaceAll("\r\n", "\n");
    let verdict = "PASS";
    if (r.error) {
        verdict = r.error.code === "ETIMEDOUT" ? "TIMEOUT" : "HARNESS-FAIL";
    } else if (r.signal || r.status === null || r.status === 127 || r.status < 0) {
        verdict = "CRASH";
    } else if (r.status !== (expected.status ?? 0)) {
        verdict = "STATUS-FAIL";
    } else if (stdout !== (expected.stdout ?? "")) {
        verdict = "OUTPUT-FAIL";
    } else if (!matchesExpectedError(stderr, name, expected)) {
        verdict = "ERROR-FAIL";
    }
    const result = {
        name,
        verdict,
        status: r.status,
        signal: r.signal,
        error: r.error ? { code: r.error.code, message: r.error.message } : null,
        stdout,
        stderr,
        expected,
    };
    console.log(`${verdict} ${name}`);
    if (verdict !== "PASS") {
        console.error(result);
    }
    return result;
}
