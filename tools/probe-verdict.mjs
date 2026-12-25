// Keep the acceptance rules independent of subprocess execution so failures
// of the toolchain itself can be tested without compiling native fixtures.
export function completed(result, expectedStatus = 0) {
    return (
        result != null &&
        result.error == null &&
        result.signal == null &&
        result.status === expectedStatus
    );
}

// A build-only gate has no execution results. Compiler probes additionally
// check each runtime against the independently specified output below.
export function staticBuildVerdict({ build, coverage }) {
    if (!completed(build)) {
        return "BUILD-FAIL";
    }
    if (!completed(coverage)) {
        return "COVERAGE-FAIL";
    }

    // Match the pinned 0.4.7 report. Unknown output must fail closed, including
    // a successful command that prints no report or a future changed format.
    if (typeof coverage.stdout !== "string") {
        return "COVERAGE-UNKNOWN";
    }
    const lines = coverage.stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
    // The compiler can report 100% static and still list dynamic statements.
    // Check all such lines before trusting the totals or the final banner.
    if (lines.some((line) => Number(/^in dynamic tier\s+(\d+)/.exec(line)?.[1]) > 0)) {
        return "DYNAMIC";
    }
    if (lines[0]?.startsWith("scriptc coverage ")) {
        lines.shift();
    }
    const analyzed = /^statements analyzed\s+([1-9]\d*)$/.exec(lines[0]);
    const statically = /^compile statically\s+(\d+)\s+\(100%\)$/.exec(lines[1]);
    if (
        !analyzed ||
        !statically ||
        !Number.isSafeInteger(Number(analyzed[1])) ||
        analyzed[1] !== statically[1] ||
        lines.length !== 3 ||
        lines[2] !== "fully static — all analyzed statements compile to native code."
    ) {
        return "COVERAGE-UNKNOWN";
    }
    return "PASS";
}

export function probeVerdict({
    build,
    coverage,
    node,
    native,
    expectedStatus = 0,
    expectedStdout,
}) {
    const verdict = staticBuildVerdict({ build, coverage });
    if (verdict !== "PASS") {
        return verdict;
    }
    if (!completed(node, expectedStatus)) {
        return "NODE-FAIL";
    }
    if (!completed(native, expectedStatus)) {
        return "NATIVE-FAIL";
    }
    if (expectedStdout !== undefined && node.stdout !== expectedStdout) {
        return "NODE-OUTPUT-FAIL";
    }
    if (expectedStdout !== undefined && native.stdout !== expectedStdout) {
        return "NATIVE-OUTPUT-FAIL";
    }
    if (native.stdout !== node.stdout) {
        return "OUTPUT-DIFF";
    }
    return "PASS";
}
