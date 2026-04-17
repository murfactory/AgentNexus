import type {
    ProposalBlueprint, ProposalTable, ProposalPage, ProposalEnum,
    IdRegistry, FieldProperties, ProposalField, ProposalObject,
} from "@/features/al-app-factory/types/blueprint";
import { createEmptyRegistry, getOrAssignId, getOrAssignFieldId, resolveDefaultIdStart } from "./id-registry";

export interface GeneratedFile { path: string; content: string; }

export interface GenerateResult {
    files: GeneratedFile[];
    /** Updated idRegistry with all newly assigned IDs. Caller should persist to blueprint.idRegistry. */
    registry: IdRegistry;
}

export class ALGenerator {
    static generate(blueprint: ProposalBlueprint, registryArg?: IdRegistry): GenerateResult {
        const registry: IdRegistry = registryArg
            ? JSON.parse(JSON.stringify(registryArg))
            : (blueprint.idRegistry
                ? JSON.parse(JSON.stringify(blueprint.idRegistry))
                : createEmptyRegistry(resolveDefaultIdStart(blueprint)));

        const files: GeneratedFile[] = [];

        const manifest = blueprint.appManifest;
        const appId = manifest?.id || crypto.randomUUID();
        const appName = manifest?.name || blueprint.title.replace(/[^a-zA-Z0-9 ]/g, '').trim();
        const publisher = manifest?.publisher || "RSM Ebner Stolz";
        const version = manifest?.version || "1.0.0.0";
        const runtime = manifest?.runtime || "14.0";

        files.push({
            path: 'app.json',
            content: JSON.stringify({
                id: appId,
                name: appName,
                publisher,
                version,
                runtime,
                dependencies: (blueprint.dependencies || []).map(d => ({
                    id: d.id, name: d.name, publisher: d.publisher, version: d.version,
                })),
                application: "24.0.0.0",
                platform: "24.0.0.0",
            }, null, 4),
        });

        for (const table of (blueprint.tables || [])) {
            const id = getOrAssignId(registry, "tables", table.name);
            table.id = id; // keep blueprint in sync
            const safeName = table.name.replace(/\s+/g, '');
            files.push({ path: `src/tables/${safeName}.Table.al`, content: generateTableAL(table, registry) });
        }

        for (const page of (blueprint.pages || [])) {
            const id = getOrAssignId(registry, "pages", page.name);
            const safeName = page.name.replace(/\s+/g, '');
            files.push({ path: `src/pages/${safeName}.Page.al`, content: generatePageAL(page, id) });
        }

        for (const en of (blueprint.enums || [])) {
            const id = getOrAssignId(registry, "enums", en.name);
            const safeName = en.name.replace(/\s+/g, '');
            files.push({ path: `src/enums/${safeName}.Enum.al`, content: generateEnumAL(en, id) });
        }

        for (const cu of (blueprint.codeunits || [])) {
            const id = getOrAssignId(registry, "codeunits", cu.name);
            const safeName = cu.name.replace(/\s+/g, '');
            files.push({ path: `src/codeunits/${safeName}.Codeunit.al`, content: generateCodeunitAL(cu, id) });
        }

        return { files, registry };
    }

    static generateSpec(blueprint: ProposalBlueprint): string {
        let md = `# Technical Specification: ${blueprint.title}\n\n`;
        md += `> ${blueprint.description}\n\n`;
        if (blueprint.tables?.length) {
            md += `## Database Schema\n`;
            blueprint.tables.forEach(t => {
                md += `### Table: ${t.name} (${t.id})\n`;
                t.fields.forEach(f => { md += `- **${f.name}** (${f.type}): ${f.description || f.caption}\n`; });
                md += `\n`;
            });
        }
        if (blueprint.pages?.length) {
            md += `## UI Components\n`;
            blueprint.pages.forEach(p => { md += `### Page: ${p.name} (${p.type})\n- Source Table: ${p.sourceTable}\n\n`; });
        }
        if (blueprint.codeunits?.length) {
            md += `## Business Logic\n`;
            blueprint.codeunits.forEach(c => { md += `### Codeunit: ${c.name}\n- Purpose: ${c.description}\n\n`; });
        }
        return md;
    }
}

function renderFieldProps(props?: FieldProperties): string {
    if (!props) return "";
    const lines: string[] = [];
    if (props.dataClassification) lines.push(`            DataClassification = ${props.dataClassification};`);
    if (props.mandatory) lines.push(`            NotBlank = true;`);
    if (props.editable === false) lines.push(`            Editable = false;`);
    if (props.minValue !== undefined) lines.push(`            MinValue = ${props.minValue};`);
    if (props.maxValue !== undefined) lines.push(`            MaxValue = ${props.maxValue};`);
    if (props.initValue) lines.push(`            InitValue = ${props.initValue};`);
    if (props.optionMembers) lines.push(`            OptionMembers = ${props.optionMembers};`);
    if (props.tableRelation) lines.push(`            TableRelation = "${props.tableRelation}";`);
    return lines.length ? "\n" + lines.join("\n") : "";
}

function generateTableAL(table: ProposalTable, registry: IdRegistry): string {
    const existingFieldCount = Object.keys(registry.fields).filter(k => k.startsWith(`${table.name}.`)).length;
    let runningFieldCount = existingFieldCount;
    const fields = table.fields.map((f) => {
        const id = getOrAssignFieldId(registry, table.name, f.name, runningFieldCount);
        if (!(registry.fields[`${table.name}.${f.name}`] <= existingFieldCount)) runningFieldCount++;
        const props = renderFieldProps(f.properties);
        return `        field(${id}; "${f.name}"; ${f.type})\n        {\n            Caption = '${f.caption || f.name}';${props}\n        }`;
    }).join('\n');

    const caption = table.caption || table.name;
    const tableTypeLine = table.tableType && table.tableType !== "Normal" ? `    TableType = ${table.tableType};\n` : "";

    return `table ${table.id} "${table.name}"
{
    DataClassification = CustomerContent;
    Caption = '${caption}';
${tableTypeLine}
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
    const groups = page.layoutGroups && page.layoutGroups.length
        ? page.layoutGroups.map(g => renderLayoutGroup(g)).join("\n")
        : `            group(General)\n            {\n                // Fields from source table\n            }`;

    const actions = page.actions && page.actions.length
        ? `\n\n    actions\n    {\n        area(Processing)\n        {\n${page.actions.map(a => renderAction(a)).join("\n")}\n        }\n    }`
        : "";

    return `page ${id} "${page.name}"
{
    PageType = ${page.type};
    SourceTable = "${page.sourceTable}";
    Caption = '${page.caption || page.name}';
    ApplicationArea = All;
    UsageCategory = ${page.type === "List" ? "Lists" : "Documents"};

    layout
    {
        area(Content)
        {
${groups}
        }
    }${actions}
}`;
}

function renderLayoutGroup(g: { caption: string; fields: { name: string; caption?: string }[] }): string {
    const safeCaption = g.caption.replace(/[^A-Za-z0-9]/g, "") || "General";
    const fields = g.fields.map(f =>
        `                field("${f.name}"; Rec."${f.name}")\n                {\n                    ApplicationArea = All;\n                    Caption = '${f.caption || f.name}';\n                }`
    ).join("\n");
    return `            group(${safeCaption})\n            {\n                Caption = '${g.caption}';\n${fields}\n            }`;
}

function renderAction(a: { name: string; caption: string; image?: string; promoted?: boolean; promotedCategory?: string }): string {
    const image = a.image ? `\n                Image = ${a.image};` : "";
    const promoted = a.promoted ? `\n                Promoted = true;\n                PromotedCategory = ${a.promotedCategory || "Process"};` : "";
    return `            action("${a.name}")\n            {\n                Caption = '${a.caption}';\n                ApplicationArea = All;${image}${promoted}\n                trigger OnAction()\n                begin\n                    // TODO: implement\n                end;\n            }`;
}

function generateEnumAL(en: ProposalEnum, id: number): string {
    const values = en.values.map((v, i) =>
        `    value(${i}; "${v}") { Caption = '${v}'; }`
    ).join('\n');
    return `enum ${id} "${en.name}"\n{\n    Extensible = true;\n    Caption = '${en.name}';\n\n${values}\n}`;
}

function generateCodeunitAL(cu: ProposalObject, id: number): string {
    const procs = (cu.procedures || []).map(p => {
        const params = p.parameters.map(param =>
            `${param.byReference ? "var " : ""}${param.name}: ${param.type}`
        ).join("; ");
        const ret = p.returnType ? `: ${p.returnType}` : "";
        const vis = p.visibility && p.visibility !== "public" ? `${p.visibility} ` : "";
        return `    ${vis}procedure ${p.name}(${params})${ret}\n    begin\n        // ${p.description || "TODO"}\n    end;`;
    }).join("\n\n");

    const subType = cu.subType && cu.subType !== "Normal" ? `\n    SubType = ${cu.subType};` : "";

    return `codeunit ${id} "${cu.name}"\n{${subType}\n    /// <summary>\n    /// ${cu.description || cu.name}\n    /// </summary>\n\n${procs}\n}`;
}
