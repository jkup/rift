import { ScriptLocalBindings } from "./script-environment.js";
import { UNDEFINED, normal, type OperationContext, type ValueCompletion } from "./runtime.js";
import type { Location } from "./syntax.js";

type ImportBinding = { readonly target: ModuleEnvironment; readonly name: string };

// Linking creates every local binding before connecting imports. ResolveExport
// supplies the ultimate local binding, so reads never recurse through aliases.
export class ModuleEnvironment extends ScriptLocalBindings {
    readonly kind = "module";
    readonly thisValue = UNDEFINED;
    private readonly imports: Map<string, ImportBinding> = new Map();

    createImportBinding(
        name: string,
        target: ModuleEnvironment,
        targetName: string,
        context: OperationContext,
        loc: Location,
    ): ValueCompletion {
        const present = target.hasBinding(targetName, loc);
        if (present.type !== "normal" || !present.value || target.imports.has(targetName)) {
            throw new Error("import target must be a resolved local binding: " + targetName);
        }
        // The import itself is initialized and immutable even while its target
        // is in the temporal dead zone. Writes therefore always throw TypeError.
        super.createImmutableBinding(name, loc);
        super.initializeBinding(name, UNDEFINED, context, loc);
        this.imports.set(name, { target, name: targetName });
        return normal();
    }

    override getBindingValue(
        name: string,
        context: OperationContext,
        loc: Location,
        strict = true,
    ): ValueCompletion {
        const imported = this.imports.get(name);
        return imported === undefined
            ? this.getLocalBindingValue(name, context, loc, strict)
            : imported.target.getLocalBindingValue(imported.name, context, loc, true);
    }

    private getLocalBindingValue(
        name: string,
        context: OperationContext,
        loc: Location,
        strict: boolean,
    ): ValueCompletion {
        return super.getBindingValue(name, context, loc, strict);
    }
}
