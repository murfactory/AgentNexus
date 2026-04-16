import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getCardEvents, getDevBoardCardById } from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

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
        if (card.user_id !== session.user.email) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        const limit = Number(new URL(req.url).searchParams.get('limit')) || 100;
        const events = await getCardEvents(id, limit);
        return NextResponse.json({ events });
    } catch (error: any) {
        console.error("Failed to fetch card events:", error);
        return NextResponse.json({ events: [] });
    }
}
