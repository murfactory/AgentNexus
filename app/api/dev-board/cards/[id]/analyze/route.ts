import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardCardById, updateCardAnalysis, moveCard } from "@/shared/lib/db/dev-board-client";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";
import { analyzeWorkItemWithClaude } from "@/features/dev-board/lib/bc-task-analyzer";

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

        // Run Claude-powered BC analysis
        const analysis = await analyzeWorkItemWithClaude(workItem, commentsData.comments);

        // Save full analysis result
        await updateCardAnalysis(id, JSON.stringify(analysis));

        // Move card to analysis lane if still in inbox
        if (card.lane === 'inbox') {
            await moveCard(id, 'analysis');
        }

        // Auto-move to ready if score >= 80
        if (analysis.status === 'ready') {
            await moveCard(id, 'ready');
        }

        // Post comment to DevOps if analysis found issues (score < 80)
        if (postComment && analysis.status !== 'ready' && analysis.devopsComment) {
            try {
                await service.addWorkItemComment(card.devops_project, card.work_item_id, analysis.devopsComment);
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
