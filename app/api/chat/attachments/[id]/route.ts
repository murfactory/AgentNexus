import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import { getAttachment } from "@/shared/lib/db/chat-client";
import { getAttachmentBuffer } from "@/shared/lib/azure/blob-attachments";

export const runtime = "nodejs";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const { id } = await ctx.params;
    const denied = await requireTileAccess("chat");
    if (denied) return denied;
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await getUserByEmail(session.user.email);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 401 });

    const att = await getAttachment(user.id, id);
    if (!att) return NextResponse.json({ error: "not_found" }, { status: 404 });

    try {
        const buf = await getAttachmentBuffer(att.blob_url);
        return new Response(new Uint8Array(buf), {
            headers: {
                "Content-Type": att.mime,
                "Content-Disposition": `inline; filename="${att.original_filename}"`,
                "Cache-Control": "private, max-age=60",
            },
        });
    } catch (err: any) {
        console.error("[chat/attachments] download failed", err);
        return NextResponse.json({ error: "download_failed", message: err?.message }, { status: 500 });
    }
}
