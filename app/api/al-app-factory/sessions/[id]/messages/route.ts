import { NextRequest } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { auth } from "@/auth";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { appendMessage } from "@/features/al-app-factory/lib/sessions.server";
import { ok, fail } from "@/features/al-app-factory/lib/api-response";

export const runtime = "nodejs";

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess("al-app-factory");
    if (denied) return denied;
    const authSession = await auth();
    const me = await getUserByEmail(authSession!.user!.email!);
    if (!me) return fail("UNAUTHORIZED", "User not provisioned");

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { role, content, metadata } = body;
    if (role !== "user" && role !== "assistant" && role !== "system") {
        return fail("VALIDATION_FAILED", "role must be 'user' | 'assistant' | 'system'");
    }
    if (typeof content !== "string" || !content.length) {
        return fail("VALIDATION_FAILED", "content must be a non-empty string");
    }
    try {
        const messageId = await appendMessage(me.id, id, role, content, metadata);
        return ok({ id: messageId });
    } catch (e: any) {
        if (e?.message === "NOT_FOUND") return fail("NOT_FOUND", "Session not found");
        if (e?.message === "FORBIDDEN") return fail("FORBIDDEN", "You do not own this session");
        throw e;
    }
}
