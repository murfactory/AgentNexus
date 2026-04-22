import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    listFolderMembers,
    addFolderMember,
    isFolderOwner,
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
    // Any folder-accessible user (owner or existing member) can list the members
    const owner = await isFolderOwner(id, u.id);
    if (!owner) {
        const members = await listFolderMembers(id);
        if (!members.some((m) => m.user_id === u.id)) {
            return NextResponse.json({ error: "Not found" }, { status: 404 });
        }
    }
    const members = await listFolderMembers(id);
    return NextResponse.json({ members });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const { id } = await ctx.params;
    if (!(await isFolderOwner(id, u.id))) {
        return NextResponse.json({ error: "Only the folder owner can add members" }, { status: 403 });
    }

    const body = (await req.json().catch(() => ({}))) as { email?: string; userId?: number };
    let targetId: number | null = null;
    if (typeof body.userId === "number") {
        targetId = body.userId;
    } else if (typeof body.email === "string" && body.email.trim()) {
        const target = await getUserByEmail(body.email.trim());
        if (!target) return NextResponse.json({ error: `Nutzer '${body.email}' nicht gefunden` }, { status: 404 });
        targetId = target.id;
    }
    if (targetId == null) return NextResponse.json({ error: "email or userId required" }, { status: 400 });
    if (targetId === u.id) return NextResponse.json({ error: "Du bist der Owner und bereits Mitglied" }, { status: 400 });

    await addFolderMember(id, targetId, u.id);
    const members = await listFolderMembers(id);
    return NextResponse.json({ members });
}
