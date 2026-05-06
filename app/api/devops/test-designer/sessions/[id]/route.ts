import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getDesignerSession,
    updateDesignerSession,
    deleteDesignerSession,
} from "@/shared/lib/db/devops-test-designer-client";

async function resolveUserId() {
    const denied = await requireTileAccess("devops");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    const user = await getUserByEmail(session.user.email);
    if (!user) return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const session = await getDesignerSession(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ session });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as { title?: string; model?: string };
    const updated = await updateDesignerSession(id, u.id, body);
    if (!updated) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ session: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const ok = await deleteDesignerSession(id, u.id);
    return NextResponse.json({ ok });
}
