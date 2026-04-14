// features/al-app-factory/lib/validate-blueprint.ts
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export interface ValidationError {
    field: string;
    message: string;
}

export function validateBlueprint(bp: ProposalBlueprint): ValidationError[] {
    const errors: ValidationError[] = [];

    if (!bp.title?.trim()) {
        errors.push({ field: "title", message: "Blueprint title is required" });
    }

    // Check for duplicate table IDs
    const tableIds = (bp.tables || []).map(t => t.id);
    const duplicateIds = tableIds.filter((id, i) => tableIds.indexOf(id) !== i);
    if (duplicateIds.length > 0) {
        errors.push({ field: "tables", message: `Duplicate table IDs: ${[...new Set(duplicateIds)].join(', ')}` });
    }

    // Check pages have sourceTable
    for (const page of bp.pages || []) {
        if (!page.sourceTable?.trim()) {
            errors.push({ field: `pages.${page.name}`, message: `Page "${page.name}" has no sourceTable` });
        }
    }

    // Check tables have at least one field
    for (const table of bp.tables || []) {
        if (!table.fields || table.fields.length === 0) {
            errors.push({ field: `tables.${table.name}`, message: `Table "${table.name}" has no fields` });
        }
    }

    return errors;
}
