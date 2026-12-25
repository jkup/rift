import { SyntheticModuleRecord } from "./synthetic-module.js";
import type { ExecutableScript } from "./script-record.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import type { ModuleRequest } from "./module-syntax.js";
import {
    languageFailure,
    normal,
    type OperationContext,
    type ThrowCompletion,
    type ValueCompletion,
} from "./runtime.js";
import type { Location } from "./syntax.js";

export type ModuleLoadCompletion = { type: "normal"; module: ModuleLinkRecord } | ThrowCompletion;
export type ModuleLoader = (
    referrer: ExecutableScript,
    request: ModuleRequest,
    context: OperationContext,
    loc: Location,
) => ModuleLoadCompletion;

function loadDependency(
    module: ModuleLinkRecord,
    request: number,
    context: OperationContext,
    loc: Location,
): ModuleLoadCompletion {
    for (const attribute of module.syntax.requests[request].attributes) {
        if (!module.record.realm.modules.supportedAttributes.has(attribute.key)) {
            return languageFailure(
                context.realm,
                "SyntaxError",
                "unsupported import attribute: " + attribute.key,
                loc,
            );
        }
    }
    const existing = module.loadedDependency(request);
    if (existing !== null) {
        return { type: "normal", module: existing };
    }
    const record = module.record;
    if (record instanceof SyntheticModuleRecord) {
        throw new Error("synthetic module cannot have dependencies");
    }
    const loader = record.realm.modules.loader;
    if (loader === null) {
        return languageFailure(context.realm, "TypeError", "module loading is unavailable", loc);
    }
    const loaded = loader(record, module.syntax.requests[request], context, loc);
    if (loaded.type === "throw") {
        return loaded;
    }
    module.connect(request, loaded.module);
    return loaded;
}

// Hosts resolve and read source through the loader. The semantic graph controls
// request identity and traversal, and never performs filesystem or network I/O.
export function loadModuleGraph(
    root: ModuleLinkRecord,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    if (root.record.realm !== context.realm) {
        throw new Error("foreign module operation context");
    }
    if (root.loaded) {
        return normal();
    }
    const visited = new Set<ModuleLinkRecord>();
    const pending = [{ module: root, next: 0 }];
    while (pending.length !== 0) {
        const tick = context.tick(loc);
        if (tick.type === "throw") {
            return tick;
        }
        const frame = pending[pending.length - 1];
        visited.add(frame.module);
        if (frame.module.loaded || frame.next === frame.module.syntax.requests.length) {
            pending.pop();
            continue;
        }
        const request = frame.module.syntax.requests[frame.next];
        const loaded = loadDependency(frame.module, frame.next, context, loc);
        if (loaded.type === "throw") {
            return loaded;
        }
        frame.next++;
        // Source-phase requests load a single record. A later request for
        // evaluation can still visit the same record and load its dependencies.
        if (request.phase !== "source" && !visited.has(loaded.module)) {
            pending.push({ module: loaded.module, next: 0 });
        }
    }
    for (const module of visited) {
        module.loaded = true;
    }
    return normal();
}
