// Nexus-App/features/al-app-factory/lib/validate-blueprint.ts
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export type Severity = "blocker" | "warning";

export interface ValidationIssue {
    severity: Severity;
    /** Dot-path to the affected blueprint field */
    path: string;
    /** Object name to highlight in the editor */
    objectName?: string;
    field?: string;
    message: string;
    /** Optional auto-fix: label + one-shot fn returning the patched blueprint */
    autoFix?: { label: string; apply: (bp: ProposalBlueprint) => ProposalBlueprint };
}

export interface ValidationResult {
    blockers: ValidationIssue[];
    warnings: ValidationIssue[];
}

const AL_NAME_RE = /^[A-Za-z0-9 _\-]+$/;

export function validateBlueprint(bp: ProposalBlueprint): ValidationResult {
    const blockers: ValidationIssue[] = [];
    const warnings: ValidationIssue[] = [];

    // Title
    if (!bp.title?.trim()) {
        blockers.push({ severity: "blocker", path: "title", message: "Der App-Titel fehlt." });
    }

    // Collect name sets for uniqueness checks
    const tableNames = new Set<string>();
    const pageNames = new Set<string>();
    const enumNames = new Set<string>();
    const codeunitNames = new Set<string>();

    (bp.tables || []).forEach((t, i) => {
        if (!t.name?.trim()) {
            blockers.push({ severity: "blocker", path: `tables[${i}].name`, message: `Tabelle #${i + 1} hat keinen Namen.` });
            return;
        }
        if (!AL_NAME_RE.test(t.name)) {
            const cleaned = t.name.replace(/[^A-Za-z0-9 _\-]/g, "");
            blockers.push({
                severity: "blocker",
                path: `tables[${i}].name`,
                objectName: t.name,
                message: `Tabellenname "${t.name}" enthält unerlaubte Zeichen.`,
                autoFix: cleaned && cleaned !== t.name ? {
                    label: `Zu "${cleaned}" umbenennen`,
                    apply: (blueprint) => {
                        const copy = JSON.parse(JSON.stringify(blueprint)) as ProposalBlueprint;
                        const table = copy.tables.find(x => x.name === t.name);
                        if (table) table.name = cleaned;
                        return copy;
                    },
                } : undefined,
            });
        }
        if (tableNames.has(t.name)) {
            blockers.push({ severity: "blocker", path: `tables[${i}].name`, objectName: t.name, message: `Tabellenname "${t.name}" ist bereits vergeben.` });
        } else {
            tableNames.add(t.name);
        }
        if (!t.fields || t.fields.length === 0) {
            blockers.push({ severity: "blocker", path: `tables.${t.name}`, objectName: t.name, message: `Tabelle "${t.name}" hat kein Feld.` });
        }
        if (!t.keys || t.keys.length === 0) {
            blockers.push({ severity: "blocker", path: `tables.${t.name}.keys`, objectName: t.name, message: `Tabelle "${t.name}" hat keinen Primary Key.` });
        }
        (t.fields || []).forEach((f, fi) => {
            if (!f.caption?.trim()) {
                warnings.push({
                    severity: "warning",
                    path: `tables.${t.name}.fields[${fi}].caption`,
                    objectName: t.name,
                    field: f.name,
                    message: `Feld "${f.name}": Caption fehlt.`,
                    autoFix: {
                        label: "Caption aus Name übernehmen",
                        apply: (blueprint) => {
                            const copy = JSON.parse(JSON.stringify(blueprint)) as ProposalBlueprint;
                            const table = copy.tables.find(x => x.name === t.name);
                            if (table) {
                                const field = table.fields.find(x => x.name === f.name);
                                if (field) field.caption = f.name;
                            }
                            return copy;
                        },
                    },
                });
            }
            if (!f.properties?.dataClassification) {
                warnings.push({
                    severity: "warning",
                    path: `tables.${t.name}.fields[${fi}].properties.dataClassification`,
                    objectName: t.name,
                    field: f.name,
                    message: `Feld "${f.name}": DataClassification fehlt.`,
                    autoFix: {
                        label: "DataClassification = CustomerContent setzen",
                        apply: (blueprint) => {
                            const copy = JSON.parse(JSON.stringify(blueprint)) as ProposalBlueprint;
                            const table = copy.tables.find(x => x.name === t.name);
                            if (table) {
                                const field = table.fields.find(x => x.name === f.name);
                                if (field) {
                                    field.properties = field.properties || {};
                                    field.properties.dataClassification = "CustomerContent";
                                }
                            }
                            return copy;
                        },
                    },
                });
            }
        });
    });

    (bp.pages || []).forEach((p, i) => {
        if (!p.name?.trim()) {
            blockers.push({ severity: "blocker", path: `pages[${i}].name`, message: `Page #${i + 1} hat keinen Namen.` });
            return;
        }
        if (pageNames.has(p.name)) {
            blockers.push({ severity: "blocker", path: `pages[${i}].name`, objectName: p.name, message: `Pagename "${p.name}" ist bereits vergeben.` });
        } else {
            pageNames.add(p.name);
        }
        if (!p.sourceTable?.trim()) {
            blockers.push({ severity: "blocker", path: `pages.${p.name}.sourceTable`, objectName: p.name, message: `Page "${p.name}" hat keine Source-Tabelle.` });
        } else if (!tableNames.has(p.sourceTable) && !isBCStandardTable(p.sourceTable)) {
            blockers.push({
                severity: "blocker",
                path: `pages.${p.name}.sourceTable`,
                objectName: p.name,
                message: `Page "${p.name}" referenziert unbekannte Tabelle "${p.sourceTable}".`,
            });
        }
        const hasFields = (p.layoutGroups || []).some(g => g.fields.length > 0) || (p.layout || []).length > 0;
        if (!hasFields) {
            warnings.push({
                severity: "warning",
                path: `pages.${p.name}.layout`,
                objectName: p.name,
                message: `Page "${p.name}" zeigt keine Felder.`,
                autoFix: {
                    label: "Default 'General'-Gruppe anlegen",
                    apply: (blueprint) => {
                        const copy = JSON.parse(JSON.stringify(blueprint)) as ProposalBlueprint;
                        const page = copy.pages.find(x => x.name === p.name);
                        if (page) {
                            page.layoutGroups = page.layoutGroups || [];
                            if (!page.layoutGroups.some(g => g.caption === "General")) {
                                page.layoutGroups.push({ caption: "General", fields: [] });
                            }
                        }
                        return copy;
                    },
                },
            });
        }
    });

    (bp.enums || []).forEach((e, i) => {
        if (!e.name?.trim()) {
            blockers.push({ severity: "blocker", path: `enums[${i}].name`, message: `Enum #${i + 1} hat keinen Namen.` });
            return;
        }
        if (enumNames.has(e.name)) {
            blockers.push({ severity: "blocker", path: `enums[${i}].name`, objectName: e.name, message: `Enumname "${e.name}" ist bereits vergeben.` });
        } else {
            enumNames.add(e.name);
        }
        if (!e.values || e.values.length === 0) {
            warnings.push({
                severity: "warning",
                path: `enums.${e.name}.values`,
                objectName: e.name,
                message: `Enum "${e.name}" hat keine Werte.`,
            });
        }
    });

    (bp.codeunits || []).forEach((c, i) => {
        if (!c.name?.trim()) {
            blockers.push({ severity: "blocker", path: `codeunits[${i}].name`, message: `Codeunit #${i + 1} hat keinen Namen.` });
            return;
        }
        if (codeunitNames.has(c.name)) {
            blockers.push({ severity: "blocker", path: `codeunits[${i}].name`, objectName: c.name, message: `Codeunitname "${c.name}" ist bereits vergeben.` });
        } else {
            codeunitNames.add(c.name);
        }
    });

    // TableRelation sanity check
    (bp.tables || []).forEach(t => {
        (t.fields || []).forEach(f => {
            const rel = f.properties?.tableRelation;
            if (rel && !tableNames.has(rel) && !isBCStandardTable(rel)) {
                warnings.push({
                    severity: "warning",
                    path: `tables.${t.name}.fields.${f.name}.tableRelation`,
                    objectName: t.name,
                    field: f.name,
                    message: `Feld "${f.name}" referenziert unbekannte Tabelle "${rel}" (weder eigene noch BC-Standard).`,
                });
            }
        });
    });

    return { blockers, warnings };
}

/** Hot-list of common BC standard tables for TableRelation autocomplete/validation */
export function isBCStandardTable(name: string): boolean {
    return BC_STANDARD_TABLES.includes(name);
}

export const BC_STANDARD_TABLES: string[] = [
    "Customer", "Vendor", "Item", "G/L Account", "Contact", "Employee",
    "Sales Header", "Sales Line", "Purchase Header", "Purchase Line",
    "Sales Invoice Header", "Sales Invoice Line",
    "Dimension", "Dimension Value", "Location", "Currency",
    "Payment Terms", "Payment Method", "Shipping Agent",
    "Item Category", "Unit of Measure", "Country/Region", "Salesperson/Purchaser",
    "Gen. Business Posting Group", "Gen. Product Posting Group",
    "Customer Posting Group", "Vendor Posting Group",
];

// Back-compat shim for any existing callers expecting ValidationError[]
export type ValidationError = ValidationIssue;
