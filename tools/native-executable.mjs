// Relative to the project root, like the emitted build/node entry points.
export function nativeExecutable(name) {
    return "build/native/" + name + (process.platform === "win32" ? ".exe" : "");
}
