import { NextRequest, NextResponse } from "next/server";
import { upsertWorker } from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

/**
 * POST /api/dev-board/worker/heartbeat
 * Worker reports alive with metadata (version, hostname, capabilities).
 * Body: { workerId, hostname, metadata? }
 */
export async function POST(req: NextRequest) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!process.env.DEVBOARD_WORKER_API_KEY || token !== process.env.DEVBOARD_WORKER_API_KEY) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { workerId, hostname, metadata } = await req.json();
        if (!workerId || !hostname) {
            return NextResponse.json({ error: "workerId and hostname required" }, { status: 400 });
        }
        await upsertWorker(workerId, hostname, metadata);
        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("Heartbeat failed:", err);
        return NextResponse.json({ error: "Heartbeat failed", details: err.message }, { status: 500 });
    }
}
