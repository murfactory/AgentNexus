import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getSwarmWorkspace, updateSwarmStatus } from "@/shared/lib/db/swarm-client";
import { resumeSwarm } from "@/features/swarm/lib/swarm-engine";

export const runtime = "nodejs";

export async function POST(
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
        const workspace = await getSwarmWorkspace(id);

        if (!workspace) {
            return NextResponse.json({ error: "Swarm not found" }, { status: 404 });
        }
        if (workspace.user_id !== session.user.email) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }
        if (workspace.status !== 'paused') {
            return NextResponse.json({ error: "Swarm is not paused" }, { status: 400 });
        }

        const updated = await updateSwarmStatus(id, 'running');

        // Fire-and-forget: resume swarm execution from where it left off
        resumeSwarm(id).catch(err => {
            console.error(`[Swarm ${id}] Resume execution failed:`, err?.message);
        });

        return NextResponse.json({ workspace: updated });
    } catch (error: any) {
        console.error("Failed to resume swarm:", error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
