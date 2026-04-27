import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    listSessionsForUser,
    createSession,
    listFoldersForUser,
} from "@/shared/lib/db/diagram-generator-client";
import { DEFAULT_CHAT_MODEL } from "@/shared/config/defaults";
import { LEGACY_MODEL_ID } from "@/shared/config/models";

async function resolveUserId(): Promise<{ id: number; email: string } | { error: NextResponse }> {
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
    return { id: user.id, email: user.email };
}

export async function GET() {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const [sessions, folders] = await Promise.all([
        listSessionsForUser(u.id),
        listFoldersForUser(u.id),
    ]);
    return NextResponse.json({ sessions, folders, currentUserId: u.id });
}

export async function POST(request: NextRequest) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const body = (await request.json().catch(() => ({}))) as {
        title?: string;
        model?: string;
    };

    const title = (body.title ?? "Neues Diagramm").trim().slice(0, 500) || "Neues Diagramm";
    const requested = (body.model ?? "").trim();
    const model = requested && requested !== LEGACY_MODEL_ID ? requested : DEFAULT_CHAT_MODEL;

    const created = await createSession(u.id, title, model);
    return NextResponse.json({ session: created }, { status: 201 });
}
