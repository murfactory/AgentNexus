import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getFolderById,
    updateFolder,
    deleteFolder,
} from "@/shared/lib/db/diagram-generator-client";

async function resolveUser(): Promise<{ id: number } | { error: NextResponse }> {
    const denied = await requireTileAccess("diagram-generator");
    if (denied) return { error: denied };
    const session = await auth();
    if (!session?.user?.email) {
        return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
    }
    const user = await getUserByEmail(session.user.email);
    if (!user) {
        return { error: NextResponse.json({ error: "User not found" }, { status: 401 }) };
    }
    return { id: user.id };
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const folder = await getFolderById(id, u.id);
    if (!folder) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ folder });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as { name?: string; description?: string | null };
    const patch: { name?: string; description?: string | null } = {};
    if (typeof body.name === "string") {
        const name = body.name.trim().slice(0, 500);
        if (!name) return NextResponse.json({ error: "name cannot be empty" }, { status: 400 });
        patch.name = name;
    }
    if (body.description === null) patch.description = null;
    else if (typeof body.description === "string") patch.description = body.description.slice(0, 4000);
    if (Object.keys(patch).length === 0) return NextResponse.json({ error: "no fields" }, { status: 400 });

    const folder = await updateFolder(id, u.id, patch);
    if (!folder) return NextResponse.json({ error: "Not found or not owner" }, { status: 404 });
    return NextResponse.json({ folder });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    const ok = await deleteFolder(id, u.id);
    if (!ok) return NextResponse.json({ error: "Not found or not owner" }, { status: 404 });
    return NextResponse.json({ ok: true });
}
