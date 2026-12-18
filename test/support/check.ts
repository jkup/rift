export function check(ok: boolean, message: string): void {
    if (!ok) {
        throw new Error(message);
    }
}
