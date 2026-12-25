import type { Value } from "./runtime.js";

class Waiter {
    next: Waiter | null = null;

    constructor(readonly resolve: Value) {}
}

type Queue = { first: Waiter; last: Waiter };

// A wait belongs to the shared storage and byte offset, even if notification
// comes from another Realm or through a different view of that storage.
export class AtomicWaiters {
    private readonly queues = new Map<number, Queue>();

    add(byteIndex: number, resolve: Value): void {
        const waiter = new Waiter(resolve);
        const queue = this.queues.get(byteIndex);
        if (queue === undefined) {
            this.queues.set(byteIndex, { first: waiter, last: waiter });
            return;
        }
        queue.last.next = waiter;
        queue.last = waiter;
    }

    take(byteIndex: number): Value | null {
        const queue = this.queues.get(byteIndex);
        if (queue === undefined) {
            return null;
        }
        const waiter = queue.first;
        if (waiter.next === null) {
            this.queues.delete(byteIndex);
        } else {
            queue.first = waiter.next;
        }
        return waiter.resolve;
    }
}
