import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getThread,
    updateThread,
    deleteThread,
    listSources,
    listThreadMcpServers,
} from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";

async function gate(): Promise<{ id: number; email: string } | { error: NextResponse }> {
    const denied = await requireTileAccess("chat");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id, email: user.email };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    const thread = await getThread(u.id, id);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const [sources, mcpServers] = await Promise.all([
        listSources(u.id, id),
        listThreadMcpServers(u.id, id),
    ]);
    return NextResponse.json({ thread, sources, mcpServers });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    const thread = await getThread(u.id, id);
    if (!thread) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as { title?: string | null; model?: string };
    await updateThread(u.id, id, {
        title: body.title !== undefined ? (body.title === null ? null : String(body.title).slice(0, 200)) : undefined,
        model: body.model !== undefined ? String(body.model) : undefined,
    });
    const updated = await getThread(u.id, id);
    return NextResponse.json({ thread: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const u = await gate();
    if ("error" in u) return u.error;
    await deleteThread(u.id, id);
    return NextResponse.json({ ok: true });
}
