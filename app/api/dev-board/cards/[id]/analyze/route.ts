import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardCardById, updateCardAnalysis, moveCard, logCardEvent, getDevBoardConfig } from "@/shared/lib/db/dev-board-client";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { analyzeWorkItemWithClaude } from "@/features/dev-board/lib/bc-task-analyzer";
import { collectWorkItemAttachments } from "@/features/dev-board/lib/ticket-attachments";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email || !session.accessToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const { postComment } = await req.json().catch(() => ({ postComment: true }));

        const card = await getDevBoardCardById(id);
        if (!card) {
            return NextResponse.json({ error: "Card not found" }, { status: 404 });
        }

        // Fetch full work item details from DevOps (including extra fields)
        const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
        const service = new AzureDevOpsService(session.accessToken, org);

        const [workItem, commentsData] = await Promise.all([
            service.getWorkItemById(card.devops_project, card.work_item_id),
            service.getWorkItemComments(card.devops_project, card.work_item_id),
        ]);

        // Lookup knowledge index from config for this project
        let knowledgeIndex: string | undefined;
        try {
            const cfg = await getDevBoardConfig(session.user.email);
            knowledgeIndex = cfg?.project_repo_map?.[card.devops_project]?.knowledgeIndex;
        } catch {}

        // Collect screenshots + file attachments (images → vision, PDF/DOCX/text → parsed).
        // Failures are captured per-attachment inside the helper and never throw, so
        // a broken download can't block the analysis.
        let attachments: Awaited<ReturnType<typeof collectWorkItemAttachments>> = [];
        try {
            attachments = await collectWorkItemAttachments({ workItem, comments: commentsData.comments, service });
        } catch (err: any) {
            console.warn(`[analyze] Attachment collection failed:`, err?.message);
        }

        // Run Claude-powered BC analysis (with optional RAG context + attachments)
        const analysis = await analyzeWorkItemWithClaude(workItem, commentsData.comments, knowledgeIndex, attachments);

        // Save full analysis result
        await updateCardAnalysis(id, JSON.stringify(analysis));

        // Log analysis event
        await logCardEvent({
            cardId: id,
            eventType: 'analysis',
            source: 'claude',
            actor: session.user.email,
            message: `KI-Analyse: Score ${analysis.score}/100 (${analysis.status})`,
            metadata: { score: analysis.score, status: analysis.status, summary: analysis.summary },
        });

        // Move card based on analysis result
        if (card.lane === 'design' || card.lane === 'analysis') {
            if (analysis.score >= 95) {
                // Fully specified → Pending Approval (Kunde gibt Freigabe)
                await moveCard(id, 'approval');
                try {
                    await service.updateWorkItem(card.devops_project, card.work_item_id, {
                        "System.State": "Pending approval",
                    });
                } catch {}
            } else {
                // Needs work → stay in Analysis
                await moveCard(id, 'analysis');
                try {
                    await service.updateWorkItem(card.devops_project, card.work_item_id, {
                        "System.State": "Analysis",
                    });
                } catch {}
            }
        }

        // Post comment to DevOps if analysis found issues (score < 95).
        // Wrap the AI-generated text with a clear disclaimer (Header) and an
        // explicit instruction to edit the Description, not reply here (Footer)
        // — otherwise consultants tend to answer the open questions inline as
        // a reply, which leaves the Description still incomplete for the next
        // analysis run.
        if (postComment && analysis.score < 95 && analysis.devopsComment) {
            // DevOps Comments rendern Markdown nicht zuverlässig — Underscores
            // und Sternchen werden als Plain-Text durchgereicht und `\n` wird
            // zu Whitespace. Daher HTML: <b>, <i>, <br> sind robust.
            const wrapped = [
                '🤖 <b>Automatische KI-Analyse (BC-Analyzer / Solution Nexus)</b>',
                '<i>Dieser Kommentar wurde von einer KI generiert, ausgelöst durch einen Klick auf "Analysieren" im Dev Board.</i>',
                '<br>',
                analysis.devopsComment,
                '<br>',
                '⚠️ <b>Bitte ergänze die fehlenden Punkte direkt in der Description des Tickets — nicht als Antwort hier in der Discussion.</b> Sonst sieht der nächste Analyse-Lauf die Ergänzungen nicht und das Ticket bleibt formal unvollständig.',
            ].join('<br>');
            try {
                await service.addWorkItemComment(card.devops_project, card.work_item_id, wrapped);
            } catch (err) {
                console.error("Failed to post AI comment to DevOps:", err);
            }
        }

        return NextResponse.json({ analysis, card: await getDevBoardCardById(id) });
    } catch (error: any) {
        console.error("Failed to analyze card:", error);
        return NextResponse.json({ error: "Analysis failed", details: error?.message }, { status: 500 });
    }
}
