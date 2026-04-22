import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getSessionById,
    updateSession,
    deleteSession,
} from "@/shared/lib/db/diagram-generator-client";
import { detectDiagramType } from "@/features/diagram-generator/lib/parse-mermaid";

async function resolveUserId(): Promise<{ id: number } | { error: NextResponse }> {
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
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const session = await getSessionById(id, u.id);
    if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ session });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const body = (await req.json().catch(() => ({}))) as {
        title?: string;
        current_code?: string;
        model?: string;
        is_public?: boolean;
        folder_id?: string | null;
    };

    const patch: {
        title?: string;
        current_code?: string;
        model?: string;
        diagram_type?: ReturnType<typeof detectDiagramType>;
        is_public?: boolean;
        folder_id?: string | null;
    } = {};

    if (typeof body.title === "string") {
        patch.title = body.title.trim().slice(0, 500);
        if (!patch.title) return NextResponse.json({ error: "title cannot be empty" }, { status: 400 });
    }
    if (typeof body.current_code === "string") {
        patch.current_code = body.current_code;
        patch.diagram_type = detectDiagramType(body.current_code);
    }
    if (typeof body.model === "string" && body.model.trim()) {
        patch.model = body.model.trim();
    }
    if (typeof body.is_public === "boolean") {
        patch.is_public = body.is_public;
    }
    if (body.folder_id === null || typeof body.folder_id === "string") {
        // Session owner can move to their own or member-of folder, or out
        // (null). Non-owners are blocked by updateSession's user_id filter.
        patch.folder_id = body.folder_id;
    }

    if (Object.keys(patch).length === 0) {
        return NextResponse.json({ error: "no fields to update" }, { status: 400 });
    }

    const updated = await updateSession(id, u.id, patch);
    if (!updated) {
        // either not found or caller isn't the owner — `updateSession` filters
        // by user_id, so a public session viewed by a non-owner returns null.
        return NextResponse.json({ error: "Not found or read-only" }, { status: 404 });
    }

    return NextResponse.json({ session: updated });
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const u = await resolveUserId();
    if ("error" in u) return u.error;

    const { id } = await ctx.params;
    const ok = await deleteSession(id, u.id);
    if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });

    return NextResponse.json({ ok: true });
}
