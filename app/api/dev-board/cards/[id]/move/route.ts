import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { moveCard, type BoardLane } from "@/shared/lib/db/dev-board-client";

export const runtime = "nodejs";

const VALID_LANES: BoardLane[] = ['design', 'analysis', 'approval', 'coding', 'code_review', 'optimizing', 'consultant_test', 'customer_test', 'go_live', 'done'];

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

        return NextResponse.json({ card });
    } catch (error: any) {
        console.error("Failed to move card:", error);
        return NextResponse.json({ error: "Failed to move card", details: error?.message }, { status: 500 });
    }
}
