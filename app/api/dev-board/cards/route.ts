import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getDevBoardCards, upsertDevBoardCard, deleteCard } from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

export async function GET() {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const cards = await getDevBoardCards(session.user.email);
        return NextResponse.json({ cards });
    } catch (error: any) {
        // Table might not exist yet (migration not run) — return empty
        console.error("Failed to fetch dev board cards:", error?.message);
        return NextResponse.json({ cards: [] });
    }
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { devopsProject, workItemId, ...fields } = await req.json();

        if (!devopsProject || !workItemId) {
            return NextResponse.json({ error: "devopsProject and workItemId required" }, { status: 400 });
        }

        const card = await upsertDevBoardCard(session.user.email, devopsProject, workItemId, fields);
        return NextResponse.json({ card });
    } catch (error: any) {
        console.error("Failed to create dev board card:", error?.message);
        return NextResponse.json({
            error: "Karte konnte nicht erstellt werden. Wurde die DB-Migration 006_dev_board.sql ausgeführt?",
            details: error?.message,
        }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest) {
    const denied = await requireTileAccess("dev-board");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { cardId } = await req.json();
        if (!cardId) {
            return NextResponse.json({ error: "cardId required" }, { status: 400 });
        }
        const ok = await deleteCard(cardId, session.user.email);
        return NextResponse.json({ ok });
    } catch (error: any) {
        return NextResponse.json({ error: "Failed to delete card", details: error?.message }, { status: 500 });
    }
}
