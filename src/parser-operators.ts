export function operatorPrecedence(op: string, structural: boolean): number {
    if (
        structural &&
        ["**=", "&=", "|=", "^=", "<<=", ">>=", ">>>=", "&&=", "||=", "??="].includes(op)
    ) {
        return 1;
    }
    if (op === "=" || op === "+=" || op === "-=" || op === "*=" || op === "/=" || op === "%=") {
        return 1;
    }
    if (op === "?") {
        return 2;
    }
    if (op === "||" || (structural && op === "??")) {
        return 3;
    }
    if (op === "&&") {
        return 4;
    }
    if (structural && op === "|") {
        return 5;
    }
    if (structural && op === "^") {
        return 6;
    }
    if (structural && op === "&") {
        return 7;
    }
    if (op === "===" || op === "!==" || op === "==" || op === "!=") {
        return 8;
    }
    if (
        op === "<" ||
        op === ">" ||
        op === "<=" ||
        op === ">=" ||
        op === "in" ||
        op === "instanceof"
    ) {
        return 9;
    }
    if (structural && (op === "<<" || op === ">>" || op === ">>>")) {
        return 10;
    }
    if (op === "+" || op === "-") {
        return 11;
    }
    if (op === "*" || op === "/" || op === "%") {
        return 12;
    }
    if (structural && op === "**") {
        return 13;
    }
    return 0;
}
