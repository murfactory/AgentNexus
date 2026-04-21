import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { moveCard, getDevBoardCardById, logCardEvent, type BoardLane } from "@/shared/lib/db/dev-board-client";
import { AzureDevOpsService } from "@/shared/lib/services/azure-devops-service";

export const runtime = "nodejs";

const VALID_LANES: BoardLane[] = ['design', 'analysis', 'approval', 'coding', 'code_review', 'optimizing', 'consultant_test', 'failed_consultant', 'customer_test', 'failed_customer', 'go_live', 'done'];

// Canonical DevOps state for each board lane. Chosen to match the reverse of
// devopsStateToLane in sync/route.ts — for lanes with multiple possible states
// (e.g. approval = "Pending approval" | "Approved by Customer") we pick the
// entry state because a manual drag usually means "move forward".
const LANE_TO_DEVOPS_STATE: Record<BoardLane, string> = {
    design: 'Design',
    analysis: 'Analysis',
    approval: 'Pending approval',
    coding: 'Coding',
    code_review: 'Code Review',
    optimizing: 'Optimizing',
    consultant_test: 'Consultant Test',
    failed_consultant: 'Failed Consultant',
    customer_test: 'Ready for Customer Test',
    failed_customer: 'Failed Customer',
    go_live: 'Ready to Go Live',
    done: 'Closed',
};

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const { lane, laneOrder } = await req.json();

        if (!lane || !VALID_LANES.includes(lane)) {
            return NextResponse.json({ error: `Invalid lane. Must be one of: ${VALID_LANES.join(', ')}` }, { status: 400 });
        }

        const card = await moveCard(id, lane, laneOrder);
        if (!card) {
            return NextResponse.json({ error: "Card not found" }, { status: 404 });
        }

        // Write the new state back to DevOps so the next sync won't overwrite the
        // drag. Failures here are non-fatal: the local lane is already updated;
        // the DevOps state will reconcile on the next sync-back.
        let devopsSyncError: string | undefined;
        if (session.accessToken) {
            const full = await getDevBoardCardById(id);
            const targetState = LANE_TO_DEVOPS_STATE[lane as BoardLane];
            if (full && targetState && full.devops_state !== targetState) {
                try {
                    const org = process.env.AZURE_DEVOPS_ORG || "rsmesmicrosoft";
                    const service = new AzureDevOpsService(session.accessToken, org);
                    await service.updateWorkItem(full.devops_project, full.work_item_id, {
                        "System.State": targetState,
                    });
                    await logCardEvent({
                        cardId: id,
                        eventType: 'state_change',
                        fieldName: 'devops_state',
                        fromValue: full.devops_state || null,
                        toValue: targetState,
                        source: 'board',
                        actor: session.user.email,
                        message: `State in DevOps gesetzt (Drag & Drop): ${full.devops_state || '—'} → ${targetState}`,
                    });
                } catch (err: any) {
                    devopsSyncError = err?.message || "DevOps state update failed";
                    console.warn(`[move] DevOps state update failed:`, devopsSyncError);
                }
            }
        }

        return NextResponse.json({ card, devopsSyncError });
    } catch (error: any) {
        console.error("Failed to move card:", error);
        return NextResponse.json({ error: "Failed to move card", details: error?.message }, { status: 500 });
    }
}
