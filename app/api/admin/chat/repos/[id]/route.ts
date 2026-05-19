import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getKnownRepo,
    updateKnownRepo,
    deleteKnownRepo,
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
    const repo = await getKnownRepo(id);
    if (!repo) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({ repo });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const denied = await adminGate();
    if (denied) return denied;
    const body = (await req.json().catch(() => ({}))) as any;
    await updateKnownRepo(id, {
        key: body.key !== undefined ? String(body.key) : undefined,
        name: body.name !== undefined ? String(body.name) : undefined,
        source: body.source,
        owner: body.owner !== undefined ? String(body.owner) : undefined,
        repo_name: body.repo_name !== undefined ? String(body.repo_name) : undefined,
        default_branch: body.default_branch !== undefined ? String(body.default_branch) : undefined,
        kind: body.kind,
        is_enabled: typeof body.is_enabled === "boolean" ? body.is_enabled : undefined,
    });
    const repo = await getKnownRepo(id);
    return NextResponse.json({ repo });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const denied = await adminGate();
    if (denied) return denied;
    await deleteKnownRepo(id);
    return NextResponse.json({ ok: true });
}
