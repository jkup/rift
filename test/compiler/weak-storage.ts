// Rift uses class identities as keys and typed WeakMaps for both WeakMap
// entries and WeakSet membership. Keep keys reachable throughout this probe.
// The coverage check must also reject a compiler that boxes these operations.
class Key {
    constructor(readonly label: string) {}
}

type Entry = { kind: "empty" } | { kind: "key"; key: Key };

const first = new Key("same");
const second = new Key("same");
const map = new WeakMap<Key, Entry>();
const members = new WeakMap<Key, boolean>();

map.set(first, { kind: "key", key: second });
members.set(second, true);
const stored = map.get(first);
console.log(
    "identity",
    map.has(first),
    map.has(second),
    stored?.kind === "key" && stored.key === second,
);
console.log("membership", members.has(first), members.get(second));
map.set(first, { kind: "empty" });
const updated = map.get(first);
console.log("replacement", updated?.kind, map.get(second) === undefined);
console.log("deletion", map.delete(first), map.delete(first), map.has(first));
console.log("independence", members.has(second), members.delete(second), members.has(second));
