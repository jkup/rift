import type { DeclarationSite, Location } from "./syntax.js";
import { stringCompare } from "./strings.js";
import { copySite } from "./script-plan-snapshot.js";

export type ImportAttribute = { readonly key: string; readonly value: string };
export type ModuleRequest = {
    readonly specifier: string;
    readonly attributes: readonly ImportAttribute[];
};
export type ImportEntry = {
    readonly request: number;
    readonly importName: string | null; // null denotes a namespace import
    readonly local: DeclarationSite;
};
export type ExportEntry =
    | {
          readonly kind: "local";
          readonly exportName: string;
          readonly localName: string;
          readonly loc: Location;
      }
    | {
          readonly kind: "indirect";
          readonly exportName: string;
          readonly importName: string;
          readonly request: number;
          readonly loc: Location;
      }
    | {
          readonly kind: "namespace";
          readonly exportName: string;
          readonly request: number;
          readonly loc: Location;
      }
    | { readonly kind: "star"; readonly request: number; readonly loc: Location };

// Parser-owned metadata for the fresh-source preparation handoff. Metadata
// alone never grants execution authority.
export class ModuleSyntax {
    hasTopLevelAwait = false;
    readonly requests: ModuleRequest[] = [];
    readonly imports: ImportEntry[] = [];
    readonly exports: ExportEntry[] = [];

    request(specifier: string, attributes: ImportAttribute[]): number {
        const sorted = attributes.slice();
        sorted.sort((left: ImportAttribute, right: ImportAttribute): number =>
            stringCompare(left.key, right.key),
        );
        for (let index = 0; index < this.requests.length; index++) {
            const existing = this.requests[index];
            if (existing.specifier === specifier && sameAttributes(existing.attributes, sorted)) {
                return index;
            }
        }
        this.requests.push({ specifier, attributes: sorted });
        return this.requests.length - 1;
    }
}

export function copyModuleSyntax(module: ModuleSyntax): ModuleSyntax {
    const copy = new ModuleSyntax();
    copy.hasTopLevelAwait = module.hasTopLevelAwait;
    for (const request of module.requests) {
        const attributes: ImportAttribute[] = [];
        for (const attribute of request.attributes) {
            attributes.push({ key: attribute.key, value: attribute.value });
        }
        copy.requests.push({ specifier: request.specifier, attributes });
    }
    for (const entry of module.imports) {
        copy.imports.push({
            request: entry.request,
            importName: entry.importName,
            local: copySite(entry.local),
        });
    }
    for (const entry of module.exports) {
        copy.exports.push({ ...entry, loc: { line: entry.loc.line, column: entry.loc.column } });
    }
    return copy;
}

function sameAttributes(
    left: readonly ImportAttribute[],
    right: readonly ImportAttribute[],
): boolean {
    if (left.length !== right.length) {
        return false;
    }
    for (let index = 0; index < left.length; index++) {
        if (left[index].key !== right[index].key || left[index].value !== right[index].value) {
            return false;
        }
    }
    return true;
}
