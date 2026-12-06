export function fail() { throw new RangeError('dependency'); }
export function nested() {
    $262.evalScript("import('./counter.mjs').then(ns=>{globalThis.nestedCount=ns.count;});");
}
