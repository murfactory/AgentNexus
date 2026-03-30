
import { ProposalBlueprint } from "@/features/chat/components/proposal-viewer";

export interface GeneratedFile {
    path: string;
    content: string;
}

export class ALGenerator {
    static generate(blueprint: ProposalBlueprint): GeneratedFile[] {
        const files: GeneratedFile[] = [];

        // 1. App.json
        files.push({
            path: 'app.json',
            content: JSON.stringify({
                "id": "guid-placeholder",
                "name": blueprint.title.replace(/[^a-zA-Z0-9]/g, ''),
                "publisher": "AL Factory",
                "version": "1.0.0.0",
                "runtime": "12.0",
                "dependencies": [],
                "application": "23.0.0.0"
            }, null, 4)
        });

        // 2. Tables
        if (blueprint.tables) {
            blueprint.tables.forEach(table => {
                const safeName = table.name.replace(/\s+/g, '');
                files.push({
                    path: `src/tables/${safeName}.Table.al`,
                    content: `table ${table.id} "${table.name}"
{
    DataClassification = CustomerContent;
    Caption = '${table.name}';
    
    fields
    {
${table.fields.map((f, i) => `        field(${i + 1}; "${f.name}"; ${f.type}) { Caption = '${f.caption}'; }`).join('\n')}
    }
    
    keys
    {
        key(PK; ${table.keys.join(',')}) { Clustered = true; }
    }
}`
                });
            });
        }

        // 3. Pages
        if (blueprint.pages) {
            blueprint.pages.forEach((page, i) => {
                 const safeName = page.name.replace(/\s+/g, '');
                 files.push({
                    path: `src/pages/${safeName}.Page.al`,
                    content: `page ${50100 + (blueprint.tables?.length || 0) + i} "${page.name}"
{
    PageType = ${page.type};
    SourceTable = "${page.sourceTable}";
    Caption = '${page.name}';
    
    layout
    {
        area(content)
        {
            group(General)
            {
                // Field placeholder
            }
        }
    }
}`
                 });
            });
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
                md += `- Source Table: ${p.sourceTable}\n`;
                md += `\n`;
            });
        }

        if (blueprint.codeunits && blueprint.codeunits.length > 0) {
            md += `## Business Logic\n`;
            blueprint.codeunits.forEach(c => {
                md += `### Codeunit: ${c.name}\n`;
                md += `- Purpose: ${c.description}\n`;
                md += `\n`;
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
