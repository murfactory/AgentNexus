import { NextRequest, NextResponse } from "next/server";
import {
    getDevBoardCardById,
    updateCardAutomation,
    moveCard,
    logCardEvent,
} from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

/**
 * POST /api/dev-board/worker/callback
 *
 * Called by GitHub Actions runner after automation finishes.
 * Auth via DEVBOARD_WORKER_API_KEY header.
 *
 * Body: {
 *   cardId: string,
 *   status: 'success' | 'failed',
 *   branchName?: string,
 *   prUrl?: string,
 *   runUrl?: string,
 *   logs?: string[],
 *   error?: string
 * }
 */
export async function POST(req: NextRequest) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    const expectedKey = process.env.DEVBOARD_WORKER_API_KEY;

    if (!expectedKey || token !== expectedKey) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const body = await req.json();
        const { cardId, status, branchName, prUrl, runUrl, logs, error } = body;

        if (!cardId || !status) {
            return NextResponse.json({ error: "cardId and status required" }, { status: 400 });
        }

        const card = await getDevBoardCardById(cardId);
        if (!card) {
            return NextResponse.json({ error: "Card not found" }, { status: 404 });
        }

        const existingLogs = card.automation_log ? JSON.parse(card.automation_log) : [];
        const mergedLogs = [...existingLogs, ...(logs || []), runUrl ? `GHA Run: ${runUrl}` : ''].filter(Boolean);

        await updateCardAutomation(cardId, {
            automation_status: status === 'success' ? 'success' : 'failed',
            automation_finished: new Date(),
            automation_log: JSON.stringify(mergedLogs),
            pr_url: prUrl || undefined,
            target_branch: branchName || undefined,
        });

        // On success → move to consultant_test (code ready for testing)
        if (status === 'success') {
            await moveCard(cardId, 'consultant_test');
        } else {
            // On failure → back to coding (or optimizing if was rework)
            await moveCard(cardId, 'coding');
        }

        await logCardEvent({
            cardId,
            eventType: 'automation',
            source: 'claude',
            actor: 'github-actions',
            message: status === 'success'
                ? `Automation erfolgreich abgeschlossen via GitHub Actions`
                : `Automation fehlgeschlagen: ${error || 'unbekannt'}`,
            metadata: { status, branchName, prUrl, runUrl },
        });

        return NextResponse.json({ ok: true });
    } catch (err: any) {
        console.error("Worker callback failed:", err);
        return NextResponse.json({ error: "Callback failed", details: err.message }, { status: 500 });
    }
}
