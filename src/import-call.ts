import type { ExecutableScript } from "./script-record.js";
import type { ModuleLinkRecord } from "./module-link-record.js";
import { loadModuleGraph } from "./module-loading.js";
import { linkModuleGraph } from "./module-linker.js";
import { evaluateLinkedModuleGraph } from "./module-evaluation.js";
import { evaluateAsyncDependencies } from "./import-defer.js";
import { importAttributes } from "./import-attributes.js";
import { toString } from "./conversion.js";
import { toPrimitive } from "./primitive-conversion.js";
import {
    GuestPromise,
    intrinsicPromiseCapability,
    fatalPromiseCompletion,
    type PromiseCapability,
} from "./promise.js";
import {
    normal,
    languageFailure,
    UNDEFINED,
    type OperationContext,
    type Value,
    type ValueCompletion,
    type ThrowCompletion,
} from "./runtime.js";
import type { ImportCallExpr, ImportPhase, Location } from "./syntax.js";

function rejectImport(
    capability: PromiseCapability,
    error: ThrowCompletion,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    return fatalPromiseCompletion(error)
        ? error
        : context.call(capability.reject, UNDEFINED, [error.value], loc);
}

function evaluateImport(
    module: ModuleLinkRecord,
    deferred: boolean,
    capability: PromiseCapability,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const linked = linkModuleGraph(module, context, loc);
    if (linked.type === "throw") {
        return rejectImport(capability, linked, context, loc);
    }
    const evaluated = deferred
        ? evaluateAsyncDependencies(module, context, loc)
        : evaluateLinkedModuleGraph(module, context, loc);
    if (evaluated.type === "throw") {
        return rejectImport(capability, evaluated, context, loc);
    }
    const namespace = deferred ? module.deferredNamespace : module.namespace;
    if (namespace === null) {
        throw new Error("linked module has no namespace");
    }
    const value: Value = { kind: "object", object: namespace };
    // With no async dependencies a deferred import resolves in this very job.
    if (deferred && evaluated.value.kind === "undefined") {
        return context.call(capability.resolve, UNDEFINED, [value], loc);
    }
    if (evaluated.value.kind !== "object" || !(evaluated.value.object instanceof GuestPromise)) {
        throw new Error("module evaluation did not return a promise");
    }
    const promise: GuestPromise = evaluated.value.object;
    const fulfilled = context.realm.createBuiltin(
        "",
        0,
        (_receiver, _args, jobContext, jobLoc): ValueCompletion =>
            jobContext.call(capability.resolve, UNDEFINED, [value], jobLoc),
    );
    return promise.then(
        null,
        { kind: "object", object: fulfilled },
        capability.reject,
        context,
        loc,
    );
}

function startImport(
    referrer: ExecutableScript,
    specifier: Value,
    options: Value,
    capability: PromiseCapability,
    context: OperationContext,
    loc: Location,
    phase: ImportPhase,
): ValueCompletion {
    const deferred = phase === "defer";
    const primitive = toPrimitive(specifier, "string", context, loc);
    if (primitive.type === "throw") {
        return primitive;
    }
    const text = toString(primitive.value, loc, context.realm);
    if (text.type === "throw") {
        return text;
    }
    const attributes = importAttributes(options, context, loc);
    if (attributes.type === "throw") {
        return attributes;
    }
    const loader = context.realm.modules.loader;
    if (loader === null) {
        return languageFailure(context.realm, "TypeError", "module loading is unavailable", loc);
    }
    const loaded = loader(
        referrer,
        { specifier: text.value, attributes: attributes.attributes, phase },
        context,
        loc,
    );
    if (loaded.type === "throw") {
        return loaded;
    }
    if (phase === "source") {
        // ContinueDynamicImport settles directly without scheduling the
        // load-graph reaction or touching the target's environment.
        const source = loaded.module.moduleSource(context, loc);
        if (source.type === "throw") {
            return source;
        }
        return context.call(capability.resolve, UNDEFINED, [source.value], loc);
    }
    const graph = loadModuleGraph(loaded.module, context, loc);
    if (graph.type === "throw") {
        return graph;
    }
    if (context.enqueueJob === undefined) {
        throw new Error("dynamic import jobs unavailable");
    }
    // ContinueDynamicImport attaches a reaction to the fulfilled load promise.
    // Even a synchronously supplied graph links in a later job.
    return context.enqueueJob(
        {
            realm: context.realm,
            run: (jobContext: OperationContext): ValueCompletion =>
                evaluateImport(loaded.module, deferred, capability, jobContext, loc),
        },
        loc,
    );
}

export function importCall(
    referrer: ExecutableScript,
    specifier: Value,
    options: Value,
    context: OperationContext,
    expression: ImportCallExpr,
): ValueCompletion {
    return importModule(referrer, specifier, options, context, expression.loc, expression.phase);
}

export function importModule(
    referrer: ExecutableScript,
    specifier: Value,
    options: Value,
    context: OperationContext,
    loc: Location,
    phase: ImportPhase = "evaluation",
): ValueCompletion {
    const capability = intrinsicPromiseCapability(context.realm);
    const started = startImport(referrer, specifier, options, capability, context, loc, phase);
    if (started.type === "throw") {
        const rejected = rejectImport(capability, started, context, loc);
        if (rejected.type === "throw") {
            return rejected;
        }
    }
    return normal(capability.promise);
}
