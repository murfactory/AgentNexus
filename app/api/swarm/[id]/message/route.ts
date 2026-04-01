import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { addSwarmMessage, getSwarmWorkspace } from "@/shared/lib/db/swarm-client";

export const runtime = "nodejs";

export async function POST(
    req: NextRequest,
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
        const { content, toAgentId } = await req.json();

        if (!content || typeof content !== 'string') {
            return NextResponse.json({ error: "content required" }, { status: 400 });
        }
        if (content.length > 5000) {
            return NextResponse.json({ error: "Message too long (max 5000 chars)" }, { status: 400 });
        }

        const workspace = await getSwarmWorkspace(id);
        if (!workspace) {
            return NextResponse.json({ error: "Swarm not found" }, { status: 404 });
        }
        if (workspace.user_id !== session.user.email) {
            return NextResponse.json({ error: "Forbidden" }, { status: 403 });
        }

        // from_agent_id = null means message from user/operator
        const message = await addSwarmMessage(
            id,
            null,
            toAgentId || null,
            'info',
            content
        );

        return NextResponse.json({ message });
    } catch (error: any) {
        console.error("Failed to send swarm message:", error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
