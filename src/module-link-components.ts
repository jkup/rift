import type { ModuleLinkRecord } from "./module-link-record.js";
import type { OperationContext, ThrowCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

type LinkFrame = { module: ModuleLinkRecord; index: number; ancestor: number; next: number };

// Iterative Tarjan traversal. Completed dependency components precede their
// importers; the modules within a cycle are instantiated together.
export function moduleLinkComponents(
    root: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): { type: "normal"; components: ModuleLinkRecord[][] } | ThrowCompletion {
    const first: LinkFrame = { module: root, index: 0, ancestor: 0, next: 0 };
    const stack: LinkFrame[] = [first];
    const visited = new Map<ModuleLinkRecord, LinkFrame>();
    const active = new Set<ModuleLinkRecord>();
    const pending: ModuleLinkRecord[] = [];
    const components: ModuleLinkRecord[][] = [];
    visited.set(root, first);
    while (stack.length !== 0) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const frame = stack[stack.length - 1];
        if (frame.module.linkFailure !== null) {
            return frame.module.linkFailure;
        }
        if (!active.has(frame.module)) {
            active.add(frame.module);
            pending.push(frame.module);
        }
        if (frame.next < frame.module.syntax.requests.length) {
            const request = frame.next;
            frame.next++;
            if (frame.module.syntax.requests[request].phase === "source") {
                continue;
            }
            const dependency = frame.module.dependency(request);
            if (dependency.linked) {
                continue;
            }
            const previous = visited.get(dependency);
            if (previous === undefined) {
                const next: LinkFrame = {
                    module: dependency,
                    index: visited.size,
                    ancestor: visited.size,
                    next: 0,
                };
                visited.set(dependency, next);
                stack.push(next);
            } else if (active.has(dependency)) {
                frame.ancestor = Math.min(frame.ancestor, previous.ancestor);
            }
            continue;
        }
        if (frame.ancestor === frame.index) {
            const component: ModuleLinkRecord[] = [];
            while (pending.length !== 0) {
                const module = pending.pop()!;
                active.delete(module);
                component.push(module);
                if (module === frame.module) {
                    break;
                }
            }
            components.push(component);
        }
        stack.pop();
        if (stack.length !== 0 && active.has(frame.module)) {
            const parent = stack[stack.length - 1];
            parent.ancestor = Math.min(parent.ancestor, frame.ancestor);
        }
    }
    return { type: "normal", components };
}
