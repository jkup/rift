import type { ModuleSourceObject } from "./module-source.js";
import type { Realm } from "./realm.js";
import { ModuleEnvironment } from "./module-environment.js";
import { ModuleSyntax } from "./module-syntax.js";
import {
    normal,
    UNDEFINED,
    type Value,
    type OperationContext,
    type ValueCompletion,
} from "./runtime.js";

// CreateDefaultExportSyntheticModule: JSON values are guest data, never source
// translated into a JavaScript wrapper. The binding becomes defined at Link and
// receives its value at Evaluate, independently of source-text declarations.
export class SyntheticModuleRecord {
    private environment: ModuleEnvironment | null = null;
    constructor(
        readonly realm: Realm,
        private readonly defaultExport: Value,
        readonly moduleSource: ModuleSourceObject | null = null,
    ) {}

    inspectModule(): ModuleSyntax {
        const syntax = new ModuleSyntax();
        syntax.exports.push({
            kind: "local",
            exportName: "default",
            localName: "default",
            loc: { line: 1, column: 1 },
        });
        return syntax;
    }

    allocateModuleEnvironment(context: OperationContext): ValueCompletion {
        if (context.realm !== this.realm) {
            throw new Error("foreign synthetic module context");
        }
        if (this.environment !== null) {
            return normal();
        }
        const environment = new ModuleEnvironment({
            kind: "global",
            record: this.realm.globalEnvironment,
        });
        const loc = { line: 1, column: 1 };
        const created = environment.createMutableBinding("default", loc);
        if (created.type === "throw") {
            return created;
        }
        const initialized = environment.initializeBinding("default", UNDEFINED, context, loc);
        if (initialized.type === "throw") {
            return initialized;
        }
        this.environment = environment;
        return normal();
    }

    moduleEnvironment(): ModuleEnvironment {
        if (this.environment === null) {
            throw new Error("synthetic module has not been linked");
        }
        return this.environment;
    }

    initializeModuleFunctions(_context: OperationContext): ValueCompletion {
        return normal();
    }

    evaluate(context: OperationContext): ValueCompletion {
        // A deferred namespace can first be read from another Realm. Linking
        // already allocated the binding in the owner Realm. Publishing the
        // prebuilt value requires no conversion or allocation in the caller.
        return this.moduleEnvironment().setMutableBinding("default", this.defaultExport, context, {
            line: 1,
            column: 1,
        });
    }
}
