import type { ProposalBlueprint, ProposalTable, ProposalPage, ProposalEnum } from "@/features/al-app-factory/types/blueprint";

export interface GeneratedFile {
    path: string;
    content: string;
}

const DEFAULT_ID_START = 50100;

export class ALGenerator {
    static generate(blueprint: ProposalBlueprint): GeneratedFile[] {
        const files: GeneratedFile[] = [];
        let nextId = DEFAULT_ID_START;

        const manifest = blueprint.appManifest;
        const appId = manifest?.id || crypto.randomUUID();
        const appName = manifest?.name || blueprint.title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
        const publisher = manifest?.publisher || "RSM Ebner Stolz";
        const version = manifest?.version || "1.0.0.0";
        const runtime = manifest?.runtime || "14.0";

        // 1. App.json
        files.push({
            path: 'app.json',
            content: JSON.stringify({
                id: appId,
                name: appName,
                publisher,
                version,
                runtime,
                dependencies: (blueprint.dependencies || []).map(d => ({
                    id: d.id, name: d.name, publisher: d.publisher, version: d.version
                })),
                application: "24.0.0.0",
                platform: "24.0.0.0",
            }, null, 4)
        });

        // 2. Tables (use their own IDs if set, otherwise running counter)
        if (blueprint.tables) {
            for (const table of blueprint.tables) {
                if (table.id >= DEFAULT_ID_START) {
                    // Table has its own ID, skip counter
                } else {
                    table.id = nextId++;
                }
                const safeName = table.name.replace(/\s+/g, '');
                files.push({
                    path: `src/tables/${safeName}.Table.al`,
                    content: generateTableAL(table),
                });
            }
            // Advance counter past any used table IDs
            const maxTableId = Math.max(...blueprint.tables.map(t => t.id), nextId - 1);
            nextId = maxTableId + 1;
        }

        // 3. Pages
        if (blueprint.pages) {
            for (const page of blueprint.pages) {
                const id = nextId++;
                const safeName = page.name.replace(/\s+/g, '');
                files.push({
                    path: `src/pages/${safeName}.Page.al`,
                    content: generatePageAL(page, id),
                });
            }
        }

        // 4. Enums
        if (blueprint.enums) {
            for (const en of blueprint.enums) {
                const id = nextId++;
                const safeName = en.name.replace(/\s+/g, '');
                files.push({
                    path: `src/enums/${safeName}.Enum.al`,
                    content: generateEnumAL(en, id),
                });
            }
        }

        // 5. Codeunits
        if (blueprint.codeunits) {
            for (const cu of blueprint.codeunits) {
                const id = cu.id ? Number(cu.id) : nextId++;
                const safeName = cu.name.replace(/\s+/g, '');
                files.push({
                    path: `src/codeunits/${safeName}.Codeunit.al`,
                    content: `codeunit ${id} "${cu.name}"\n{\n    /// <summary>\n    /// ${cu.description || cu.name}\n    /// </summary>\n}`,
                });
            }
        }

        return files;
    }

    static generateSpec(blueprint: ProposalBlueprint): string {
        let md = `# Technical Specification: ${blueprint.title}\n\n`;
        md += `> ${blueprint.description}\n\n`;

        if (blueprint.tables && blueprint.tables.length > 0) {
            md += `## Database Schema\n`;
            blueprint.tables.forEach(t => {
                md += `### Table: ${t.name} (${t.id})\n`;
                t.fields.forEach(f => {
                    md += `- **${f.name}** (${f.type}): ${f.description || f.caption}\n`;
                });
                md += `\n`;
            });
        }

        if (blueprint.pages && blueprint.pages.length > 0) {
            md += `## UI Components\n`;
            blueprint.pages.forEach(p => {
                md += `### Page: ${p.name} (${p.type})\n`;
                md += `- Source Table: ${p.sourceTable}\n\n`;
            });
        }

        if (blueprint.codeunits && blueprint.codeunits.length > 0) {
            md += `## Business Logic\n`;
            blueprint.codeunits.forEach(c => {
                md += `### Codeunit: ${c.name}\n`;
                md += `- Purpose: ${c.description}\n\n`;
            });
        }

        md += `## Implementation Steps\n`;
        md += `1. Setup workspace and dependencies.\n`;
        md += `2. Create defined tables and enums.\n`;
        md += `3. Implement pages and extend existing entities.\n`;
        md += `4. Write business logic in Codeunits.\n`;
        md += `5. Verify build and permissions.\n`;

        return md;
    }
}

function generateTableAL(table: ProposalTable): string {
    const fields = table.fields.map((f, i) =>
        `        field(${i + 1}; "${f.name}"; ${f.type})\n        {\n            Caption = '${f.caption}';\n        }`
    ).join('\n');

    return `table ${table.id} "${table.name}"
{
    DataClassification = CustomerContent;
    Caption = '${table.name}';

    fields
    {
${fields}
    }

    keys
    {
        key(PK; ${table.keys.map(k => `"${k}"`).join(', ')}) { Clustered = true; }
    }
}`;
}

function generatePageAL(page: ProposalPage, id: number): string {
    return `page ${id} "${page.name}"
{
    PageType = ${page.type};
    SourceTable = "${page.sourceTable}";
    Caption = '${page.name}';

    layout
    {
        area(Content)
        {
            group(General)
            {
                // Fields from source table
            }
        }
    }
}`;
}

function generateEnumAL(en: ProposalEnum, id: number): string {
    const values = en.values.map((v, i) =>
        `    value(${i}; "${v}") { Caption = '${v}'; }`
    ).join('\n');

    return `enum ${id} "${en.name}"
{
    Extensible = true;
    Caption = '${en.name}';

${values}
}`;
}
