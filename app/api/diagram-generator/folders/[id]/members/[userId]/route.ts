import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { removeFolderMember, isFolderOwner } from "@/shared/lib/db/diagram-generator-client";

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

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string; userId: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id, userId: userIdStr } = await ctx.params;
    const targetId = Number(userIdStr);
    if (!Number.isFinite(targetId)) return NextResponse.json({ error: "invalid userId" }, { status: 400 });

    // Allow either the folder owner OR the member themselves to remove (leave folder)
    const owner = await isFolderOwner(id, u.id);
    if (!owner && targetId !== u.id) {
        return NextResponse.json({ error: "Only the folder owner can remove others" }, { status: 403 });
    }
    const ok = await removeFolderMember(id, targetId);
    if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
}
