import { NextRequest } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getSession, getMessages, patchSession, archiveSession, type PatchInput } from "@/features/al-app-factory/lib/sessions.server";
import { ok, fail } from "@/features/al-app-factory/lib/api-response";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    const row = await getSession(me.id, id);
    if (!row) return fail("NOT_FOUND", "Session not found or not accessible");
    const messages = await getMessages(id);
    const isOwner = row.user_id === me.id;
    return ok({ session: row, messages, isOwner });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    const body = (await req.json().catch(() => ({}))) as PatchInput;
    try {
        const row = await patchSession(me.id, id, body);
        if (!row) return fail("NOT_FOUND", "Session not found");
        return ok(row);
    } catch (e: any) {
        if (e?.message === "FORBIDDEN") return fail("FORBIDDEN", "You do not own this session");
        throw e;
    }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    try {
        const done = await archiveSession(me.id, id);
        if (!done) return fail("NOT_FOUND", "Session not found");
        return ok({ archived: true });
    } catch (e: any) {
        if (e?.message === "FORBIDDEN") return fail("FORBIDDEN", "You do not own this session");
        throw e;
    }
}
