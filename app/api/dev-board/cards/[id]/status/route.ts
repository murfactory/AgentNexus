import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardCardById } from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

/**
 * Automation Status Polling Endpoint
 *
 * Returns the current automation status and logs for a card.
 * The UI polls this endpoint while automation is running.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const card = await getDevBoardCardById(id);

        if (!card) {
            return NextResponse.json({ error: "Card not found" }, { status: 404 });
        }

        const logs = card.automation_log ? JSON.parse(card.automation_log) : [];

        return NextResponse.json({
            id: card.id,
            lane: card.lane,
            automation_status: card.automation_status,
            automation_started: card.automation_started,
            automation_finished: card.automation_finished,
            target_branch: card.target_branch,
            pr_url: card.pr_url,
            logs,
            logCount: logs.length,
        });
    } catch (error: any) {
        return NextResponse.json({ error: "Failed to fetch status", details: error?.message }, { status: 500 });
    }
}
