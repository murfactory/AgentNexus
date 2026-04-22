import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    listFoldersForUser,
    createFolder,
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

export async function GET() {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const folders = await listFoldersForUser(u.id);
    return NextResponse.json({ folders });
}

export async function POST(request: NextRequest) {
    const u = await resolveUser();
    if ("error" in u) return u.error;
    const body = (await request.json().catch(() => ({}))) as { name?: string; description?: string | null };
    const name = (body.name ?? "").trim().slice(0, 500);
    if (!name) return NextResponse.json({ error: "name required" }, { status: 400 });
    const description = body.description === null || body.description === undefined
        ? null
        : String(body.description).slice(0, 4000);
    const folder = await createFolder(u.id, name, description);
    return NextResponse.json({ folder }, { status: 201 });
}
