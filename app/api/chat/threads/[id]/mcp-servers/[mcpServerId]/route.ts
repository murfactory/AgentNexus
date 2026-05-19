import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { removeThreadMcpServer } from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";

export async function DELETE(
    _req: NextRequest,
    ctx: { params: Promise<{ id: string; mcpServerId: string }> },
) {
    const { id: threadId, mcpServerId } = await ctx.params;
    const denied = await requireTileAccess("chat");
    if (denied) return denied;
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await getUserByEmail(session.user.email);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 401 });
    await removeThreadMcpServer(user.id, threadId, mcpServerId);
    return NextResponse.json({ ok: true });
}
