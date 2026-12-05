export type DynamicFunctionKind = "ordinary" | "generator" | "async" | "async-generator";
export function dynamicFunctionName(
    kind: DynamicFunctionKind,
): "Function" | "GeneratorFunction" | "AsyncFunction" | "AsyncGeneratorFunction" {
    switch (kind) {
        case "async-generator":
            return "AsyncGeneratorFunction";
        case "async":
            return "AsyncFunction";
        case "generator":
            return "GeneratorFunction";
        case "ordinary":
            return "Function";
    }
}
