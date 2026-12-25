import { parseSync, visitorKeys } from "oxc-parser";

const supported = new Set([
    "global",
    "createRealm",
    "evalScript",
    "detachArrayBuffer",
    "AbstractModuleSource",
    "IsHTMLDDA",
]);

// Inspect references, not raw substrings in comments, messages or regex literals.
// Literal source passed to the standard dynamic-source entry points is inspected
// too. Unknown computed $262 services remain outside the supported profile.
export function needsUnsupportedHost(text, async, depth = 0) {
    if (!text.includes("$262") && !text.includes("$DONE")) {
        return false;
    }
    if (depth > 8) {
        return true;
    }
    const parsed = parseSync("test.js", text, { preserveParens: false });
    let unsupported = false;
    function visit(node) {
        if (!node?.type || unsupported) {
            return;
        }
        if (node.type === "Identifier" && node.name === "$DONE" && !async) {
            unsupported = true;
        }
        if (
            node.type === "MemberExpression" &&
            node.object.type === "Identifier" &&
            node.object.name === "$262"
        ) {
            const name = node.computed ? node.property.value : node.property.name;
            unsupported ||= !supported.has(name);
        }
        if (
            (node.type === "CallExpression" || node.type === "NewExpression") &&
            dynamicSource(node.callee)
        ) {
            for (const argument of node.arguments) {
                if (argument.type === "Literal" && typeof argument.value === "string") {
                    unsupported ||= needsUnsupportedHost(argument.value, async, depth + 1);
                }
            }
        }
        for (const key of visitorKeys[node.type] ?? []) {
            const children = node[key];
            for (const child of Array.isArray(children) ? children : [children]) {
                visit(child);
            }
        }
    }
    visit(parsed.program);
    // An unparseable test cannot safely establish which host calls it contains.
    // Preserve the conservative skip only when parsing could not produce a tree.
    return unsupported || (parsed.program.body.length === 0 && parsed.errors.length > 0);
}

function dynamicSource(callee) {
    return (
        (callee.type === "Identifier" && ["eval", "Function"].includes(callee.name)) ||
        (callee.type === "MemberExpression" &&
            ["eval", "evalScript", "Function"].includes(
                callee.computed ? callee.property.value : callee.property.name,
            ))
    );
}
