import { NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listExternalMcpServers } from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";

export async function GET() {
    const denied = await requireTileAccess("chat");
    if (denied) return denied;
    const servers = await listExternalMcpServers(false);
    return NextResponse.json({
        servers: servers.map((s) => ({
            id: s.id,
            key: s.key,
            name: s.name,
            transport: s.transport,
        })),
    });
}
