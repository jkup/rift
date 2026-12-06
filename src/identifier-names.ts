export function isStrictReservedIdentifier(name: string): boolean {
    switch (name) {
        case "implements":
        case "interface":
        case "package":
        case "private":
        case "protected":
        case "public":
        case "static":
            return true;
        default:
            return false;
    }
}

const RESERVED =
    " let function if else while return throw break continue this true false null const var for do new class extends super async await yield import export switch case default try catch finally delete typeof void in instanceof with debugger enum implements interface package private protected public static null eval arguments ";

export function isParserReserved(name: string): boolean {
    return RESERVED.includes(" " + name + " ");
}
export function isContextualIdentifier(
    name: string,
    bounded: boolean,
    yieldReserved: boolean,
    awaitReserved: boolean,
): boolean {
    return (
        !isParserReserved(name) ||
        name === "arguments" ||
        name === "eval" ||
        name === "async" ||
        (bounded &&
            ((name === "await" && !awaitReserved) ||
                (name === "yield" && !yieldReserved) ||
                name === "let" ||
                isStrictReservedIdentifier(name)))
    );
}
