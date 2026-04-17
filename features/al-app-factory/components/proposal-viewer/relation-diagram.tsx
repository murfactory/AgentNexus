"use client";
import { MermaidRenderer } from "./mermaid-renderer";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";

export function RelationDiagram({ blueprint }: { blueprint: ProposalBlueprint }) {
    const mermaid = buildMermaid(blueprint);
    return <MermaidRenderer chart={mermaid} />;
}

function buildMermaid(bp: ProposalBlueprint): string {
    const lines: string[] = ["erDiagram"];

    (bp.tables || []).forEach(t => {
        const fields = (t.fields || []).slice(0, 10).map(f => {
            const safeType = (f.type || "").replace(/[^A-Za-z0-9]/g, "") || "string";
            return `        ${safeType} ${f.name.replace(/[^A-Za-z0-9_]/g, "_")}`;
        }).join("\n");
        lines.push(`    ${mermaidSafe(t.name)} {\n${fields}\n    }`);
    });

    (bp.tables || []).forEach(t => {
        (t.fields || []).forEach(f => {
            const rel = f.properties?.tableRelation;
            if (rel && (bp.tables || []).some(x => x.name === rel)) {
                lines.push(`    ${mermaidSafe(t.name)} }|--|| ${mermaidSafe(rel)} : "${f.name}"`);
            }
        });
    });

    (bp.pages || []).forEach(p => {
        if (p.sourceTable && (bp.tables || []).some(x => x.name === p.sourceTable)) {
            lines.push(`    ${mermaidSafe(p.sourceTable)} ||..o{ ${mermaidSafe(p.name)} : "Page: ${p.type}"`);
        }
    });

    return lines.join("\n");
}

function mermaidSafe(name: string): string {
    return name.replace(/[^A-Za-z0-9_]/g, "_");
}
