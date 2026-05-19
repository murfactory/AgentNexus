import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getExternalMcpServer } from "@/shared/lib/db/chat-client";
import { probeChatMcp } from "@/features/chat/lib/external-mcp";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const server = await getExternalMcpServer(id);
    if (!server) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const result = await probeChatMcp(server);
    return NextResponse.json(result);
}
