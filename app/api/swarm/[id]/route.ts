import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getSwarmFullState } from "@/shared/lib/db/swarm-client";

export const runtime = "nodejs";

export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const denied = await requireTileAccess("factory");
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const { id } = await params;
        const state = await getSwarmFullState(id);

        if (!state) {
            return NextResponse.json({ error: "Swarm not found" }, { status: 404 });
        }

        if (state.workspace.user_id !== session.user.email) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        return NextResponse.json(state);
    } catch (error: any) {
        console.error("Failed to fetch swarm state:", error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
