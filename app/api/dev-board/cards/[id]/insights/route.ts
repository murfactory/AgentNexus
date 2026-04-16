import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardCardById, getDevBoardConfig, getCardEvents } from "@/shared/lib/db/dev-board-client";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { generateCompletion } from "@/shared/lib/ai/ai-service";
import { DEFAULT_BC_ANALYZER_MODEL } from "@/shared/config/defaults";
import { searchAndFormat } from "@/shared/lib/rag/rag-search";
import { searchAndFormatMsLearn } from "@/shared/lib/rag/ms-learn-search";

export const runtime = "nodejs";

const INSIGHTS_SYSTEM_PROMPT = `Du bist ein Senior Microsoft Business Central Berater und Projektleiter.
Deine Aufgabe: Ein AI-Insight-Report für ein DevBoard-Ticket erstellen.

Sei präzise, hilfreich und pragmatisch. Erfinde nichts — wenn Informationen fehlen, sage es.
Antworte IMMER in gültigem JSON.`;

/**
 * POST /api/dev-board/cards/[id]/insights
 * Generates AI insights for a ticket: status, next steps, risks, effort, similar tickets.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const card = await getDevBoardCardById(id);
        if (!card) return NextResponse.json({ error: "Card not found" }, { status: 404 });
        if (card.user_id !== session.user.email) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
        const service = new AzureDevOpsService(session.accessToken, org);

        // Fetch fresh work item + comments + recent events
        const [workItem, commentsData, events] = await Promise.all([
            service.getWorkItemById(card.devops_project, card.work_item_id).catch(() => null),
            service.getWorkItemComments(card.devops_project, card.work_item_id).catch(() => ({ comments: [] })),
            getCardEvents(id, 30),
        ]);

        // RAG-Lookup for customer context + MS Learn
        const cfg = await getDevBoardConfig(session.user.email).catch(() => null);
        const knowledgeIndex = cfg?.project_repo_map?.[card.devops_project]?.knowledgeIndex;
        const insightQuery = `${card.title || ""} ${card.description || ""}`.substring(0, 2000);
        let ragContext = "";
        let msLearnContext = "";
        if (knowledgeIndex) {
            try {
                ragContext = await searchAndFormat(
                    { indexName: knowledgeIndex, query: insightQuery, topK: 3, scoreThreshold: 0.6 },
                    "Kunden-Kontext"
                );
            } catch {}
        }
        try {
            msLearnContext = await searchAndFormatMsLearn(insightQuery, 3);
        } catch {}

        // Build insights prompt
        const f: any = workItem?.fields || {};
        const analysis = card.ai_analysis ? JSON.parse(card.ai_analysis) : null;

        const recentEvents = events.slice(0, 10).map(e =>
            `- ${e.created_at}: ${e.event_type} ${e.field_name ? `(${e.field_name})` : ''} ${e.message || ''}`
        ).join('\n');

        const recentComments = (commentsData.comments || []).slice(0, 10).map((c: any) =>
            `[${c.createdBy?.displayName || 'Unknown'} — ${c.createdDate}]: ${c.text}`
        ).join('\n\n---\n\n');

        const prompt = `Erstelle einen Insight-Report für dieses DevBoard-Ticket.

## Ticket
- **ID:** AB#${card.work_item_id}
- **Titel:** ${card.title}
- **Typ:** ${card.work_item_type}
- **Projekt:** ${card.devops_project}
- **Aktueller State:** ${card.devops_state || '-'} (Board Lane: ${card.lane})
- **Iterationen:** ${card.iteration_count}
- **Rollen:** Kunde: ${card.customer_contact || '?'}, Berater: ${card.consultant_contact || '?'}, Dev: ${card.developer_contact || '?'}
- **Auto-Development:** ${card.auto_development ? 'Ja' : 'Nein'}

## Beschreibung
Goal: ${f["Custom.Goal"] || '-'}
As-Is: ${f["Custom.As_Is"] || f["Custom.AsIs"] || '-'}
To-Be: ${f["Custom.To_Be"] || f["Custom.ToBe"] || '-'}
Edge Cases: ${f["Custom.Edge_Cases"] || f["Custom.EdgeCases"] || '-'}
Out of Scope: ${f["Custom.Out_of_Scope"] || f["Custom.OutOfScope"] || '-'}
Test Failed: ${f["Custom.Test_Failed"] || f["Custom.TestFailed"] || '-'}
System.Description: ${card.description || '-'}

## KI-Analyse (falls durchgeführt)
${analysis ? `Score: ${analysis.score}/100, Status: ${analysis.status}, Komplexität: ${analysis.estimatedComplexity}\nSummary: ${analysis.summary}` : '(nicht durchgeführt)'}

## Letzte Events
${recentEvents || '(keine)'}

## Letzte Kommentare
${recentComments || '(keine)'}

${ragContext}
${msLearnContext}

## Deine Aufgabe
Antworte als JSON mit genau dieser Struktur:

{
    "status": "<1-2 Sätze: Wo steht das Ticket gerade? Wer wartet auf wen?>",
    "healthScore": <0-100: Ticket-Gesundheit — hoch = läuft gut, niedrig = blockiert/problematisch>,
    "blockers": ["<Was blockiert den Fortschritt?>"],
    "nextSteps": [
        {"role": "Berater|Entwickler|Kunde|KI", "action": "<was muss getan werden>", "reason": "<warum>"}
    ],
    "risks": [
        {"level": "low|medium|high", "description": "<Risiko>", "mitigation": "<wie entschärfen>"}
    ],
    "effortEstimate": {
        "size": "xs|s|m|l|xl",
        "hours": "<geschätzte Stunden als Range, z.B. 4-8h>",
        "reasoning": "<warum diese Schätzung>"
    },
    "customerContextUsed": <true wenn du RAG-Kontext genutzt hast>,
    "summary": "<Executive Summary in 2-3 Sätzen für einen schnellen Überblick>",
    "keyFindings": ["<Wichtigste Erkenntnisse, max 5>"]
}`;

        const response = await generateCompletion(
            DEFAULT_BC_ANALYZER_MODEL,
            [{ role: 'user', content: prompt }],
            INSIGHTS_SYSTEM_PROMPT,
            'json_object'
        );

        let jsonStr = response.trim();
        if (jsonStr.startsWith('```')) {
            jsonStr = jsonStr.replace(/^```(?:json)?\n?/, '').replace(/\n?```$/, '');
        }
        const insights = JSON.parse(jsonStr);

        return NextResponse.json({
            insights,
            generatedAt: new Date().toISOString(),
            usedKnowledgeIndex: !!knowledgeIndex && !!ragContext,
        });
    } catch (err: any) {
        console.error("Insights generation failed:", err);
        return NextResponse.json({ error: "Insights failed", details: err.message }, { status: 500 });
    }
}
