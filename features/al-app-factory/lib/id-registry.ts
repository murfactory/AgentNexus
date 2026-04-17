// Nexus-App/features/al-app-factory/lib/id-registry.ts
import type { IdRegistry, ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

const ENV_DEFAULT_START = Number(process.env.AL_DEFAULT_ID_START) || 50100;

/** Determine starting ID with priority: manifest.idRange.from > ENV > hardcoded 50100 */
export function resolveDefaultIdStart(bp: ProposalBlueprint): number {
    const manifestRange: any = (bp.appManifest as any)?.idRange;
    if (manifestRange?.from && Number.isFinite(manifestRange.from)) {
        return Number(manifestRange.from);
    }
    return ENV_DEFAULT_START;
}

export function createEmptyRegistry(start: number): IdRegistry {
    return {
        tables: {}, pages: {}, codeunits: {}, enums: {}, fields: {}, nextId: start,
    };
}

/** Get or create an ID for a named object. Writes back to registry.nextId if new. */
export function getOrAssignId(
    reg: IdRegistry,
    kind: "tables" | "pages" | "codeunits" | "enums" | "queries" | "reports" | "xmlPorts" | "tableExtensions" | "pageExtensions",
    name: string,
): number {
    const slot = (reg as any)[kind] as Record<string, number> | undefined;
    if (!slot) {
        (reg as any)[kind] = {} as Record<string, number>;
    }
    const bucket = (reg as any)[kind] as Record<string, number>;
    if (bucket[name] !== undefined) return bucket[name];
    const id = reg.nextId++;
    bucket[name] = id;
    return id;
}

/** Get or assign a field ID within a table. Fields live in a flat namespace "Table.Field" starting at 1. */
export function getOrAssignFieldId(reg: IdRegistry, tableName: string, fieldName: string, existingCountForTable: number): number {
    const key = `${tableName}.${fieldName}`;
    if (reg.fields[key] !== undefined) return reg.fields[key];
    const id = existingCountForTable + 1;
    reg.fields[key] = id;
    return id;
}
