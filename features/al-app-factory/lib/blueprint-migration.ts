// Nexus-App/features/al-app-factory/lib/blueprint-migration.ts
import type {
    ProposalBlueprint,
    ProposalPage,
    PageLayoutGroup,
    IdRegistry,
} from "@/features/al-app-factory/types/blueprint";

/**
 * Normalize a blueprint loaded from a repo to the current schema.
 * - Adds idRegistry if missing (extracted from existing IDs).
 * - Converts legacy flat `layout` into `layoutGroups` when empty.
 * - Fills in defaults for tableType etc.
 *
 * Safe to call on already-current blueprints (idempotent).
 */
export function migrateBlueprint(bp: ProposalBlueprint): ProposalBlueprint {
    const migrated: ProposalBlueprint = JSON.parse(JSON.stringify(bp));

    if (!migrated.idRegistry) {
        migrated.idRegistry = buildIdRegistryFromBlueprint(migrated);
    }

    (migrated.pages || []).forEach((p: ProposalPage) => {
        if (!p.layoutGroups && p.layout && p.layout.length > 0) {
            p.layoutGroups = [{
                caption: "General",
                fields: p.layout
                    .filter(f => f.type === "Field")
                    .map(f => ({ name: f.name, caption: f.caption })),
            }];
        }
    });

    (migrated.tables || []).forEach(t => {
        if (!t.tableType) t.tableType = "Normal";
    });

    return migrated;
}

function buildIdRegistryFromBlueprint(bp: ProposalBlueprint): IdRegistry {
    const reg: IdRegistry = {
        tables: {}, pages: {}, codeunits: {}, enums: {}, fields: {}, nextId: 50100,
    };
    let maxId = 50099;

    (bp.tables || []).forEach(t => {
        if (typeof t.id === "number") {
            reg.tables[t.name] = t.id;
            maxId = Math.max(maxId, t.id);
        }
        (t.fields || []).forEach((f, i) => {
            reg.fields[`${t.name}.${f.name}`] = i + 1;
        });
    });
    (bp.codeunits || []).forEach(cu => {
        const id = typeof cu.id === "number" ? cu.id : Number(cu.id);
        if (!isNaN(id)) {
            reg.codeunits[cu.name] = id;
            maxId = Math.max(maxId, id);
        }
    });
    // Pages/enums didn't have stable IDs in legacy blueprints — leave empty, generator will assign fresh
    reg.nextId = maxId + 1;
    return reg;
}
