import { NextRequest, NextResponse } from "next/server";
import { getDevBoardCardById, getDevBoardConfig } from "@/shared/lib/db/dev-board-client";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { searchAndFormat } from "@/shared/lib/rag/rag-search";
import { searchAndFormatMsLearn } from "@/shared/lib/rag/ms-learn-search";

export const runtime = "nodejs";

/**
 * GET /api/dev-board/cards/[id]/prompt?isRework=true|false
 *
 * Returns the full Claude prompt (implementation brief + work item context)
 * for use by GitHub Actions runner. Auth via DEVBOARD_WORKER_API_KEY.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    const expectedKey = process.env.DEVBOARD_WORKER_API_KEY;

    if (!expectedKey || token !== expectedKey) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const card = await getDevBoardCardById(id);
        if (!card) {
            return NextResponse.json({ error: "Card not found" }, { status: 404 });
        }

        const isRework = new URL(req.url).searchParams.get('isRework') === 'true';
        const analysis = card.ai_analysis ? JSON.parse(card.ai_analysis) : null;
        const brief = analysis?.implementationBrief || card.description || '';

        // Fetch full work item context for rework
        let fullContext = '';
        if (isRework && process.env.AZURE_DEVOPS_ORG && process.env.DEVBOARD_WORKER_ADO_TOKEN) {
            try {
                const service = new AzureDevOpsService(
                    process.env.DEVBOARD_WORKER_ADO_TOKEN,
                    process.env.AZURE_DEVOPS_ORG
                );
                const [wi, commentsData] = await Promise.all([
                    service.getWorkItemById(card.devops_project, card.work_item_id),
                    service.getWorkItemComments(card.devops_project, card.work_item_id),
                ]);
                const f = wi.fields || {};
                const structured: Record<string, string> = {
                    Goal: f["Custom.Goal"] || '',
                    'As-Is': f["Custom.As_Is"] || f["Custom.AsIs"] || '',
                    'To-Be': f["Custom.To_Be"] || f["Custom.ToBe"] || '',
                    'Edge Cases': f["Custom.Edge_Cases"] || f["Custom.EdgeCases"] || '',
                    'Out of Scope': f["Custom.Out_of_Scope"] || f["Custom.OutOfScope"] || '',
                    'Test Failed': f["Custom.Test_Failed"] || f["Custom.TestFailed"] || '',
                };
                const parts: string[] = [];
                for (const [k, v] of Object.entries(structured)) {
                    if (v) parts.push(`### ${k}\n${v}`);
                }
                const sorted = [...commentsData.comments].sort((a, b) =>
                    new Date(a.createdDate).getTime() - new Date(b.createdDate).getTime()
                );
                parts.push(`\n### Alle Kommentare (${sorted.length})`);
                for (const c of sorted.slice(-30)) {
                    parts.push(`\n**[${c.createdBy?.displayName || 'Unknown'} — ${c.createdDate}]**\n${c.text}`);
                }
                fullContext = parts.join('\n');
            } catch (err) {
                console.error("Failed to fetch full context:", err);
            }
        }

        // Build prompt
        let prompt: string;
        if (isRework) {
            prompt = `# REWORK: AB#${card.work_item_id}

Du hast dieses Ticket bereits bearbeitet. Feedback oder neue Anforderungen liegen vor.

## Ticket
- **Titel:** ${card.title}
- **Typ:** ${card.work_item_type}

## Vollständiger Ticket-Kontext
${fullContext || '(Kontext konnte nicht geladen werden — nutze git log und Branch-Code)'}

## Ursprünglicher Implementation Brief
${brief}

## Deine Aufgaben
1. Gesamtes Ticket neu lesen
2. Branch-History prüfen (git log, git diff)
3. DEVBOARD_SUMMARY.md und DEVBOARD_REWORK.md lesen falls vorhanden
4. Delta identifizieren und nur nötige Änderungen umsetzen
5. Tests aktualisieren
6. DEVBOARD_REWORK.md schreiben (was geändert, warum)
KEIN reset, KEIN revert.
`;
        } else {
            prompt = `# Entwicklungsaufgabe: AB#${card.work_item_id}

## Ticket
- **Titel:** ${card.title}
- **Typ:** ${card.work_item_type}
- **Projekt:** ${card.devops_project}

## Implementation Brief
${brief}

## Beschreibung aus DevOps
${card.description || '(keine Beschreibung)'}

## Deine Aufgaben
1. Code verstehen
2. Änderungen implementieren
3. Tests schreiben (GIVEN-WHEN-THEN)
4. Permission Sets aktualisieren
5. DEVBOARD_SUMMARY.md schreiben (was gemacht, Dateien, offene Punkte)
KEIN eigener commit — das macht die Automation.
`;
        }

        const ragQuery = `${card.title || ""} ${card.description || ""}`.substring(0, 2000);

        // RAG: customer knowledge
        try {
            const cfg = await getDevBoardConfig(card.user_id);
            const knowledgeIndex = cfg?.project_repo_map?.[card.devops_project]?.knowledgeIndex;
            if (knowledgeIndex) {
                const ragContext = await searchAndFormat(
                    { indexName: knowledgeIndex, query: ragQuery, topK: 5, scoreThreshold: 0.6 },
                    "Kunden-Wissen (Base-Code + Historie)"
                );
                if (ragContext) prompt += `\n\n${ragContext}\n`;
            }
        } catch {}

        // MS Learn
        try {
            const msLearn = await searchAndFormatMsLearn(ragQuery, 3);
            if (msLearn) prompt += `\n\n${msLearn}\n`;
        } catch {}

        return new NextResponse(prompt, {
            headers: { 'Content-Type': 'text/markdown' },
        });
    } catch (err: any) {
        console.error("Prompt endpoint failed:", err);
        return NextResponse.json({ error: "Failed to build prompt", details: err.message }, { status: 500 });
    }
}
