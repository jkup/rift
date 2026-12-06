import { executeTest } from "./runner-execute.mjs";

export async function checkModuleHarness(store, execution) {
    const harness = await Promise.all([store.include("assert.js"), store.include("sta.js")]);
    const controls = [
        [
            "self-and-await",
            "import {value as imported} from './runner-module-control.js'; export const value=7; await 0; assert.sameValue(imported,7); assert.sameValue(this,undefined);",
            null,
        ],
        [
            "runtime",
            "await 0; throw new RangeError('module control');",
            { phase: "runtime", type: "RangeError" },
        ],
        [
            "resolution",
            "import {missing} from './runner-module-control.js'; throw new Test262Error('body ran');",
            { phase: "resolution", type: "SyntaxError" },
        ],
        ["parse", "export const missing;", { phase: "parse", type: "SyntaxError" }],
    ];
    const results = [];
    for (const [name, source, negative] of controls) {
        const input = await store.snapshot(
            Buffer.from(source),
            "test/runner-module-control.js",
            "test",
        );
        const row = {
            path: input.unit.path,
            variant: "module",
            async: false,
            negative,
            inputs: [...harness, input],
        };
        results.push({ control: `module:${name}`, ...(await executeTest(row, execution)) });
    }
    return results;
}
