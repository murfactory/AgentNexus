import { NextRequest, NextResponse } from "next/server";
import { claimCard, logCardEvent } from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

/**
 * POST /api/dev-board/worker/claim/[id]
 * Atomically claims a card for a worker. Returns 409 if already claimed.
 * Body: { workerId: string }
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!process.env.DEVBOARD_WORKER_API_KEY || token !== process.env.DEVBOARD_WORKER_API_KEY) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const { workerId } = await req.json();
        if (!workerId) {
            return NextResponse.json({ error: "workerId required" }, { status: 400 });
        }

        const claimed = await claimCard(id, workerId);
        if (!claimed) {
            return NextResponse.json({ error: "Card already claimed or not pending" }, { status: 409 });
        }

        await logCardEvent({
            cardId: id,
            eventType: 'automation',
            source: 'claude',
            actor: workerId,
            message: `Worker ${workerId} hat Ticket übernommen`,
        });

        return NextResponse.json({ ok: true, card: claimed });
    } catch (err: any) {
        console.error("Claim failed:", err);
        return NextResponse.json({ error: "Claim failed", details: err.message }, { status: 500 });
    }
}
