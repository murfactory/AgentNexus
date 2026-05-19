import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getExternalMcpServer,
    updateExternalMcpServer,
    deleteExternalMcpServer,
} from "@/shared/lib/db/chat-client";

export const runtime = "nodejs";

async function adminGate(): Promise<NextResponse | null> {
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await getUserByEmail(session.user.email);
    if (!user || user.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    return null;
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const denied = await adminGate();
    if (denied) return denied;
    const server = await getExternalMcpServer(id);
    if (!server) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({ server });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const denied = await adminGate();
    if (denied) return denied;
    const body = (await req.json().catch(() => ({}))) as any;
    await updateExternalMcpServer(id, {
        key: body.key !== undefined ? String(body.key) : undefined,
        name: body.name !== undefined ? String(body.name) : undefined,
        transport: body.transport,
        url: body.url !== undefined ? String(body.url) : undefined,
        auth_type: body.auth_type,
        auth_secret_ref: body.auth_secret_ref !== undefined
            ? (body.auth_secret_ref === null ? null : String(body.auth_secret_ref))
            : undefined,
        is_enabled: typeof body.is_enabled === "boolean" ? body.is_enabled : undefined,
    });
    const server = await getExternalMcpServer(id);
    return NextResponse.json({ server });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const denied = await adminGate();
    if (denied) return denied;
    await deleteExternalMcpServer(id);
    return NextResponse.json({ ok: true });
}
