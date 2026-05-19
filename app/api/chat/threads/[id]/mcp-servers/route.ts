import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getThread,
    listThreadMcpServers,
    addThreadMcpServer,
    getExternalMcpServer,
} from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";

async function gate(): Promise<{ id: number; email: string } | { error: NextResponse }> {
    const denied = await requireTileAccess("chat");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const user = await getUserByEmail(session.user.email);
    if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { id: user.id, email: user.email };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    const thread = await getThread(u.id, id);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const mcpServers = await listThreadMcpServers(u.id, id);
    return NextResponse.json({
        mcpServers: mcpServers.map((m) => ({ id: m.id, key: m.key, name: m.name })),
    });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id: threadId } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    const thread = await getThread(u.id, threadId);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const body = (await req.json().catch(() => ({}))) as { mcpServerId?: string };
    const serverId = (body.mcpServerId ?? "").toString().trim();
    if (!serverId) return NextResponse.json({ error: "invalid_server" }, { status: 400 });

    const srv = await getExternalMcpServer(serverId);
    if (!srv || !srv.is_enabled) return NextResponse.json({ error: "server_not_found" }, { status: 404 });

    await addThreadMcpServer(u.id, threadId, serverId);
    return NextResponse.json({ ok: true }, { status: 201 });
}
