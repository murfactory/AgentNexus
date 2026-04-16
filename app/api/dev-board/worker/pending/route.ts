import { NextRequest, NextResponse } from "next/server";
import { getPendingCards, getDevBoardConfig } from "@/shared/lib/db/dev-board-client";
import { decryptSecret } from "@/shared/lib/crypto/secret-encryption";

export const runtime = "nodejs";

/**
 * GET /api/dev-board/worker/pending?userEmail=...
 * Returns cards that need automation (pending or in Coding state without running).
 * Auth via DEVBOARD_WORKER_API_KEY.
 */
export async function GET(req: NextRequest) {
    const authHeader = req.headers.get('authorization') || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!process.env.DEVBOARD_WORKER_API_KEY || token !== process.env.DEVBOARD_WORKER_API_KEY) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const userEmail = new URL(req.url).searchParams.get('userEmail') || undefined;
        const cards = await getPendingCards(userEmail);

        // Enrich cards with repo config so worker has everything it needs
        const enriched = await Promise.all(cards.map(async (card) => {
            const cfg = await getDevBoardConfig(card.user_id).catch(() => null);
            const repoMapping = cfg?.project_repo_map?.[card.devops_project];
            return {
                ...card,
                _repo: repoMapping ? {
                    repoUrl: repoMapping.repoUrl,
                    localPath: repoMapping.localPath,
                    baseBranch: repoMapping.baseBranch || 'main',
                    patSecret: repoMapping.patSecret ? decryptSecret(repoMapping.patSecret) : null,
                } : null,
                _isRework: !!card.pr_url, // rework if PR already exists
            };
        }));

        return NextResponse.json({ cards: enriched });
    } catch (err: any) {
        console.error("Worker pending failed:", err);
        return NextResponse.json({ error: "Failed to fetch pending cards", details: err.message }, { status: 500 });
    }
}
