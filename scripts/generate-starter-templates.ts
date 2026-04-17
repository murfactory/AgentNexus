// Generates starter .docx files with docxtemplater-compatible placeholders.
// Output: scripts/out/BRD-Starter.docx and scripts/out/SVD-Starter.docx
// Run: npx tsx scripts/generate-starter-templates.ts

import { Document, Paragraph, HeadingLevel, TextRun, Packer, AlignmentType, Table, TableRow, TableCell, WidthType, BorderStyle } from "docx";
import { writeFileSync, mkdirSync } from "fs";
import { resolve } from "path";

const OUT_DIR = resolve(__dirname, "out");
mkdirSync(OUT_DIR, { recursive: true });

function h1(text: string): Paragraph {
    return new Paragraph({ text, heading: HeadingLevel.HEADING_1, spacing: { before: 400, after: 200 } });
}
function h2(text: string): Paragraph {
    return new Paragraph({ text, heading: HeadingLevel.HEADING_2, spacing: { before: 300, after: 150 } });
}
function p(text: string): Paragraph {
    return new Paragraph({ children: [new TextRun(text)], spacing: { after: 120 } });
}
function raw(text: string): Paragraph {
    // Placeholder paragraph — preserves {...} tokens so docxtemplater can replace them
    return new Paragraph({ children: [new TextRun({ text, break: 0 })], spacing: { after: 120 } });
}

function tableCell(text: string, bold = false): TableCell {
    return new TableCell({
        children: [new Paragraph({ children: [new TextRun({ text, bold })] })],
        margins: { top: 80, bottom: 80, left: 100, right: 100 },
    });
}

/**
 * Build a docx Table whose body row contains docxtemplater loop tokens:
 *   row 1: header
 *   row 2: {#loopKey} ... {/loopKey} wrapping one cell per column
 * docxtemplater's table-loop rules require the opening {#...} and closing {/...} on the same row.
 */
function loopTable(loopKey: string, columns: Array<{ key: string; label: string }>, widthsPct: number[]): Table {
    const totalPct = widthsPct.reduce((s, w) => s + w, 0);
    const normalized = widthsPct.map((w) => Math.round((w / totalPct) * 9000));

    const headerRow = new TableRow({
        tableHeader: true,
        children: columns.map((c, i) =>
            new TableCell({
                children: [new Paragraph({ children: [new TextRun({ text: c.label, bold: true })] })],
                width: { size: normalized[i], type: WidthType.DXA },
                margins: { top: 80, bottom: 80, left: 100, right: 100 },
            }),
        ),
    });

    const bodyCells: TableCell[] = columns.map((c, i) => {
        const isFirst = i === 0;
        const isLast = i === columns.length - 1;
        const text = `${isFirst ? `{#${loopKey}}` : ""}{${c.key}}${isLast ? `{/${loopKey}}` : ""}`;
        return new TableCell({
            children: [new Paragraph({ children: [new TextRun({ text })] })],
            width: { size: normalized[i], type: WidthType.DXA },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
        });
    });

    const bodyRow = new TableRow({ children: bodyCells });

    return new Table({
        rows: [headerRow, bodyRow],
        width: { size: 9000, type: WidthType.DXA },
        borders: {
            top: { style: BorderStyle.SINGLE, size: 4, color: "888888" },
            bottom: { style: BorderStyle.SINGLE, size: 4, color: "888888" },
            left: { style: BorderStyle.SINGLE, size: 4, color: "888888" },
            right: { style: BorderStyle.SINGLE, size: 4, color: "888888" },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
            insideVertical: { style: BorderStyle.SINGLE, size: 4, color: "CCCCCC" },
        },
    });
}

// ─────────────── BRD ───────────────

const brd = new Document({
    sections: [{
        properties: {},
        children: [
            new Paragraph({
                text: "Business Requirements Document",
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
                spacing: { after: 300 },
            }),
            new Paragraph({
                children: [new TextRun({ text: "{project_name}", size: 32, bold: true })],
                alignment: AlignmentType.CENTER,
                spacing: { after: 600 },
            }),

            h1("1. Executive Summary"),
            raw("{executive_summary}"),

            h1("2. Scope"),
            h2("2.1 In-Scope"),
            raw("{in_scope}"),
            h2("2.2 Out-of-Scope"),
            raw("{out_of_scope}"),
            h2("2.3 Annahmen & Abhängigkeiten"),
            raw("{assumptions}"),

            h1("3. Ist-Zustand"),
            raw("{current_state}"),

            h1("4. Soll-Zustand"),
            raw("{future_state}"),

            h1("5. Funktionale Anforderungen"),
            loopTable("requirements",
                [{ key: "id", label: "ID" }, { key: "title", label: "Anforderung" }, { key: "priority", label: "Priorität" }],
                [10, 75, 15]),

            h1("6. Nicht-funktionale Anforderungen"),
            loopTable("non_functional_requirements",
                [{ key: "id", label: "ID" }, { key: "category", label: "Kategorie" }, { key: "description", label: "Beschreibung" }],
                [10, 25, 65]),

            h1("7. User Stories"),
            raw("{user_stories}"),

            h1("8. Abnahmekriterien"),
            raw("{acceptance_criteria}"),

            h1("9. Risiken & Gegenmaßnahmen"),
            loopTable("risks",
                [{ key: "id", label: "ID" }, { key: "risk", label: "Risiko" }, { key: "mitigation", label: "Gegenmaßnahme" }],
                [10, 45, 45]),

            h1("10. Timeline & Meilensteine"),
            raw("{timeline}"),
        ],
    }],
});

// ─────────────── SVD ───────────────

const svd = new Document({
    sections: [{
        properties: {},
        children: [
            new Paragraph({
                text: "Solution Verification Document",
                heading: HeadingLevel.TITLE,
                alignment: AlignmentType.CENTER,
                spacing: { after: 300 },
            }),
            new Paragraph({
                children: [new TextRun({ text: "{project_name}", size: 32, bold: true })],
                alignment: AlignmentType.CENTER,
                spacing: { after: 600 },
            }),

            h1("1. Dokumentinformationen"),
            p("Version: {document_version}"),
            p("Datum: {document_date}"),
            p("Autor: {author}"),
            p("Referenziertes BRD: {brd_reference}"),

            h1("2. Lösungsübersicht"),
            raw("{solution_overview}"),

            h1("3. Architektur"),
            raw("{architecture_description}"),
            h2("3.1 Betroffene BC-Objekte"),
            loopTable("bc_objects",
                [{ key: "type", label: "Typ" }, { key: "id", label: "ID" }, { key: "name", label: "Name" }, { key: "action", label: "Aktion" }],
                [15, 10, 50, 25]),

            h1("4. Testfälle"),
            loopTable("test_cases",
                [{ key: "id", label: "TC-ID" }, { key: "title", label: "Titel" }, { key: "priority", label: "Priorität" }, { key: "status", label: "Status" }],
                [12, 58, 15, 15]),

            h1("5. Datenverifikation"),
            raw("{data_verification}"),

            h1("6. Integrationsverifikation"),
            raw("{integration_verification}"),

            h1("7. Berechtigungen"),
            loopTable("permissions",
                [{ key: "permission_set", label: "Permission Set" }, { key: "description", label: "Beschreibung" }],
                [35, 65]),

            h1("8. Bekannte Einschränkungen"),
            raw("{known_issues}"),

            h1("9. Deployment-Schritte"),
            raw("{deployment_steps}"),

            h1("10. Abnahme"),
            p("Projektleiter: _________________________  Datum: ___________"),
            p("Fachbereich:   _________________________  Datum: ___________"),
            p("IT:            _________________________  Datum: ___________"),
        ],
    }],
});

async function main() {
    const brdBuf = await Packer.toBuffer(brd);
    const svdBuf = await Packer.toBuffer(svd);

    const brdPath = resolve(OUT_DIR, "BRD-Starter.docx");
    const svdPath = resolve(OUT_DIR, "SVD-Starter.docx");

    writeFileSync(brdPath, brdBuf);
    writeFileSync(svdPath, svdBuf);

    console.log("✓ wrote", brdPath, `(${(brdBuf.length / 1024).toFixed(1)} KB)`);
    console.log("✓ wrote", svdPath, `(${(svdBuf.length / 1024).toFixed(1)} KB)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
