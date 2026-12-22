import { createArgumentsObject } from "./arguments-object.js";
import type { Realm } from "./realm.js";
import {
    normal,
    UNDEFINED,
    type OperationContext,
    type ThrowCompletion,
    type Value,
    type ValueCompletion,
} from "./runtime.js";
import type {
    Declaration,
    DeclarationScope,
    ScriptDeclarationPlan,
} from "./script-declaration-types.js";
import {
    ScriptDeclarativeEnvironment,
    type ScriptFunctionEnvironment,
    type ScriptBindingCell,
} from "./script-environment.js";
import type { FunctionExecution } from "./script-internal-types.js";
import type { FormalParameter, Location } from "./syntax.js";

type LocalEnvironment = ScriptFunctionEnvironment | ScriptDeclarativeEnvironment;

type FunctionBindings = {
    realm: Realm;
    scope: DeclarationScope;
    loc: Location;
    parameters: readonly FormalParameter[];
    rest: boolean;
    parameterExpressions: boolean;
    hasPatterns: boolean;
    needsArguments: boolean;
};

// Copy source positions before handing them to a potentially reentrant context.
export function bindingTick(context: OperationContext, loc: Location): ValueCompletion {
    return context.tick({ line: loc.line, column: loc.column });
}

// The last function with a given name wins. Materialization later runs in
// source order and captures the lexical environment of the body.
function selectFunctions(
    plan: ScriptDeclarationPlan,
    scope: DeclarationScope,
    context: OperationContext,
): { type: "normal"; selected: Set<string>; winners: Declaration[] } | ThrowCompletion {
    const selected = new Set<string>();
    const winners: Declaration[] = [];
    for (let i = scope.varDeclarations.length - 1; i >= 0; i--) {
        const declaration = plan.declarations[scope.varDeclarations[i]];
        const tick = bindingTick(context, declaration.site.loc);
        if (tick.type === "throw") {
            return tick;
        }
        if (declaration.kind === "function" && !selected.has(declaration.site.name)) {
            selected.add(declaration.site.name);
            winners.push(declaration);
        }
    }
    winners.reverse();

    return { type: "normal", selected, winners };
}

function createParameters(
    parameterEnvironment: LocalEnvironment,
    scope: DeclarationScope,
    hasDuplicates: boolean,
    context: OperationContext,
): ThrowCompletion | null {
    for (const formal of scope.formals) {
        const tick = bindingTick(context, formal.loc);
        if (tick.type === "throw") {
            return tick;
        }
        const present = parameterEnvironment.hasBinding(formal.name, formal.loc);
        if (present.type === "throw") {
            return present;
        }
        if (present.value) {
            continue;
        }
        const created = parameterEnvironment.createMutableBinding(formal.name, formal.loc);
        if (created.type === "throw") {
            return created;
        }
        if (hasDuplicates) {
            const initialized = parameterEnvironment.initializeBinding(
                formal.name,
                UNDEFINED,
                context,
                formal.loc,
            );
            if (initialized.type === "throw") {
                return initialized;
            }
        }
    }

    return null;
}

function bindArguments(
    bindings: FunctionBindings,
    parameterEnvironment: LocalEnvironment,
    argumentsList: Value[],
    execution: FunctionExecution,
    context: OperationContext,
): ValueCompletion {
    const { scope, realm, loc, parameterExpressions, hasPatterns, rest } = bindings;
    const mapped = !scope.strict && !parameterExpressions && !hasPatterns && !rest;
    const cells: (ScriptBindingCell | null)[] = [];
    // Only the final occurrence of a repeated parameter aliases arguments.
    if (mapped) {
        const last = new Map<string, number>();
        for (let i = 0; i < scope.formals.length; i++) {
            last.set(scope.formals[i].name, i);
        }
        for (let i = 0; i < scope.formals.length; i++) {
            const name = scope.formals[i].name;
            cells.push(last.get(name) === i ? parameterEnvironment.parameterCell(name) : null);
        }
    }
    const object = createArgumentsObject(
        realm,
        argumentsList,
        mapped ? execution.callee : null,
        cells,
        context,
        loc,
    );
    if (object.type === "throw") {
        return object;
    }
    const created = scope.strict
        ? parameterEnvironment.createImmutableBinding("arguments", loc)
        : parameterEnvironment.createMutableBinding("arguments", loc);
    if (created.type === "throw") {
        return created;
    }

    return parameterEnvironment.initializeBinding("arguments", object.value, context, loc);
}

function collectRest(
    realm: Realm,
    argumentsList: Value[],
    start: number,
    context: OperationContext,
    loc: Location,
): ValueCompletion {
    const array = realm.createArray();
    for (let j = start; j < argumentsList.length; j++) {
        const copyTick = bindingTick(context, loc);
        if (copyTick.type === "throw") {
            return copyTick;
        }
        const defined = array.defineOwnProperty(
            String(j - start),
            {
                value: argumentsList[j],
                writable: true,
                enumerable: true,
                configurable: true,
            },
            context,
            loc,
        );
        if (defined.type === "throw") {
            return defined;
        }
        if (!defined.value) {
            throw new Error("fresh rest array element invariant");
        }
    }

    return normal({ kind: "object", object: array });
}

function initializeParameters(
    bindings: FunctionBindings,
    parameterEnvironment: LocalEnvironment,
    argumentsList: Value[],
    hasDuplicates: boolean,
    execution: FunctionExecution | null,
    context: OperationContext,
): ThrowCompletion | null {
    const parameters = bindings.parameters;
    for (let i = 0; i < parameters.length; i++) {
        const parameter = parameters[i];
        const loc = parameter.kind === "identifier" ? parameter.site.loc : parameter.pattern.loc;
        const tick = bindingTick(context, loc);
        if (tick.type === "throw") {
            return tick;
        }
        let value = i < argumentsList.length ? argumentsList[i] : UNDEFINED;
        const initializer = parameter.initializer;
        if (value.kind === "undefined" && initializer !== null) {
            if (execution === null) {
                throw new Error("missing parameter execution");
            }
            const evaluated = execution.evaluate(
                initializer,
                parameter.kind === "identifier" ? parameter.site.name : null,
            );
            if (evaluated.type === "throw") {
                return evaluated;
            }
            value = evaluated.value;
        }

        if (bindings.rest && i === parameters.length - 1) {
            const rest = collectRest(bindings.realm, argumentsList, i, context, loc);
            if (rest.type === "throw") {
                return rest;
            }
            value = rest.value;
        }
        if (parameter.kind === "pattern") {
            if (execution === null) {
                throw new Error("missing parameter pattern execution");
            }
            const initialized = execution.initializePattern(
                parameter.pattern,
                value,
                parameterEnvironment,
            );
            if (initialized.type === "throw") {
                return initialized;
            }
            continue;
        }
        const initialized = hasDuplicates
            ? parameterEnvironment.setMutableBinding(
                  parameter.site.name,
                  value,
                  context,
                  loc,
                  false,
              )
            : parameterEnvironment.initializeBinding(parameter.site.name, value, context, loc);
        if (initialized.type === "throw") {
            return initialized;
        }
    }

    return null;
}

function prepareParameters(
    bindings: FunctionBindings,
    environment: ScriptFunctionEnvironment,
    argumentsList: Value[],
    execution: FunctionExecution | null,
    context: OperationContext,
): { type: "normal"; environment: LocalEnvironment } | ThrowCompletion {
    const { scope, parameterExpressions, hasPatterns } = bindings;
    let parameterEnvironment: LocalEnvironment = environment;
    if (parameterExpressions && !scope.strict) {
        const tick = bindingTick(context, bindings.loc);
        if (tick.type === "throw") {
            return tick;
        }
        parameterEnvironment = new ScriptDeclarativeEnvironment(environment);
    }
    if ((parameterExpressions || hasPatterns) && execution !== null) {
        execution.enter(parameterEnvironment);
    }
    const parameterNames = new Set(scope.formals.map((formal) => formal.name));
    const hasDuplicates = parameterNames.size !== scope.formals.length;
    if (hasDuplicates && (scope.strict || parameterExpressions || hasPatterns || bindings.rest)) {
        throw new Error("invalid duplicate parameter activation");
    }

    const failure = createParameters(parameterEnvironment, scope, hasDuplicates, context);
    if (failure !== null) {
        return failure;
    }
    if (bindings.needsArguments) {
        if (execution === null) {
            throw new Error("missing arguments execution");
        }
        const bound = bindArguments(
            bindings,
            parameterEnvironment,
            argumentsList,
            execution,
            context,
        );
        if (bound.type === "throw") {
            return bound;
        }
    }
    const initialized = initializeParameters(
        bindings,
        parameterEnvironment,
        argumentsList,
        hasDuplicates,
        execution,
        context,
    );
    if (initialized !== null) {
        return initialized;
    }
    return { type: "normal", environment: parameterEnvironment };
}

// Parameter expressions can create closures. Their environment must remain
// separate from body variables, which initially copy matching parameter values
// unless a hoisted function will provide that binding.
function initializeVariables(
    bindings: FunctionBindings,
    plan: ScriptDeclarationPlan,
    variableEnvironment: LocalEnvironment,
    parameterEnvironment: LocalEnvironment,
    selected: Set<string>,
    context: OperationContext,
): ThrowCompletion | null {
    for (const id of bindings.scope.varDeclarations) {
        const site = plan.declarations[id].site;
        const tick = bindingTick(context, site.loc);
        if (tick.type === "throw") {
            return tick;
        }
        const present = variableEnvironment.hasBinding(site.name, site.loc);
        if (present.type === "throw") {
            return present;
        }
        if (present.value) {
            continue;
        }
        const createTick = bindingTick(context, site.loc);
        if (createTick.type === "throw") {
            return createTick;
        }
        const created = variableEnvironment.createMutableBinding(site.name, site.loc);
        if (created.type === "throw") {
            return created;
        }
        const initializeTick = bindingTick(context, site.loc);
        if (initializeTick.type === "throw") {
            return initializeTick;
        }
        let initialValue = UNDEFINED;
        if (bindings.parameterExpressions && !selected.has(site.name)) {
            const parameter = parameterEnvironment.hasBinding(site.name, site.loc);
            if (parameter.type === "throw") {
                return parameter;
            }
            if (parameter.value) {
                const value = parameterEnvironment.getBindingValue(site.name, context, site.loc);
                if (value.type === "throw") {
                    return value;
                }
                initialValue = value.value;
            }
        }
        const initialized = variableEnvironment.initializeBinding(
            site.name,
            initialValue,
            context,
            site.loc,
        );
        if (initialized.type === "throw") {
            return initialized;
        }
    }

    return null;
}

function initializeLegacyFunctions(
    plan: ScriptDeclarationPlan,
    scopeId: number,
    variableEnvironment: LocalEnvironment,
    context: OperationContext,
): ThrowCompletion | null {
    if (plan.legacyBlockFunctions === undefined) {
        return null;
    }
    for (const id of plan.legacyBlockFunctions) {
        const declaration = plan.declarations[id];
        if (declaration.variableScope !== scopeId || declaration.site.name === "arguments") {
            continue;
        }
        const site = declaration.site;
        const tick = bindingTick(context, site.loc);
        if (tick.type === "throw") {
            return tick;
        }
        const present = variableEnvironment.hasBinding(site.name, site.loc);
        if (present.type === "throw") {
            return present;
        }
        if (present.value) {
            continue;
        }
        const created = variableEnvironment.createMutableBinding(site.name, site.loc);
        if (created.type === "throw") {
            return created;
        }
        const initialized = variableEnvironment.initializeBinding(
            site.name,
            UNDEFINED,
            context,
            site.loc,
        );
        if (initialized.type === "throw") {
            return initialized;
        }
    }

    return null;
}

function prepareBody(
    bindings: FunctionBindings,
    plan: ScriptDeclarationPlan,
    variableEnvironment: LocalEnvironment,
    context: OperationContext,
): { type: "normal"; environment: LocalEnvironment } | ThrowCompletion {
    // Sloppy functions separate body lexicals from parameter/var bindings,
    // even when empty. Hoisted functions capture this body environment.
    let lexicalEnvironment: LocalEnvironment = variableEnvironment;
    if (!bindings.scope.strict) {
        const tick = bindingTick(context, bindings.loc);
        if (tick.type === "throw") {
            return tick;
        }
        lexicalEnvironment = new ScriptDeclarativeEnvironment(variableEnvironment);
    }
    for (const id of bindings.scope.lexicalDeclarations) {
        const declaration = plan.declarations[id];
        const site = declaration.site;
        const tick = bindingTick(context, site.loc);
        if (tick.type === "throw") {
            return tick;
        }
        const created =
            declaration.kind === "const"
                ? lexicalEnvironment.createImmutableBinding(site.name, site.loc)
                : lexicalEnvironment.createMutableBinding(site.name, site.loc);
        if (created.type === "throw") {
            return created;
        }
    }

    return { type: "normal", environment: lexicalEnvironment };
}

// The script record owns the activation key and materializes the winning
// functions. These phases only establish bindings in the validated activation.
export function prepareFunctionBindings(
    bindings: FunctionBindings,
    plan: ScriptDeclarationPlan,
    environment: ScriptFunctionEnvironment,
    argumentsList: Value[],
    execution: FunctionExecution | null,
    context: OperationContext,
):
    | {
          type: "normal";
          variableEnvironment: LocalEnvironment;
          lexicalEnvironment: LocalEnvironment;
          winners: Declaration[];
      }
    | ThrowCompletion {
    const functions = selectFunctions(plan, bindings.scope, context);
    if (functions.type === "throw") {
        return functions;
    }
    const parameters = prepareParameters(bindings, environment, argumentsList, execution, context);
    if (parameters.type === "throw") {
        return parameters;
    }
    const parameterEnvironment = parameters.environment;
    let variableEnvironment: LocalEnvironment = parameterEnvironment;
    if (bindings.parameterExpressions) {
        const tick = bindingTick(context, bindings.loc);
        if (tick.type === "throw") {
            return tick;
        }
        variableEnvironment = new ScriptDeclarativeEnvironment(parameterEnvironment);
    }

    const variables = initializeVariables(
        bindings,
        plan,
        variableEnvironment,
        parameterEnvironment,
        functions.selected,
        context,
    );
    if (variables !== null) {
        return variables;
    }
    const legacy = initializeLegacyFunctions(plan, bindings.scope.id, variableEnvironment, context);
    if (legacy !== null) {
        return legacy;
    }
    const body = prepareBody(bindings, plan, variableEnvironment, context);
    if (body.type === "throw") {
        return body;
    }
    return {
        type: "normal",
        variableEnvironment,
        lexicalEnvironment: body.environment,
        winners: functions.winners,
    };
}
