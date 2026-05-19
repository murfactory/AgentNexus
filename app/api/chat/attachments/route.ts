import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getUserByEmail } from "@/shared/lib/db/workspace-client";
import {
    getThread,
    createAttachment,
    addSource,
} from "@/shared/lib/db/chat-client";
import { uploadAttachment } from "@/shared/lib/azure/blob-attachments";

export const runtime = "nodejs";
export const maxDuration = 120;

const ALLOWED_MIME = new Set([
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "text/markdown",
    "text/csv",
    "image/png",
    "image/jpeg",
    "image/webp",
]);
const MAX_BYTES = 10 * 1024 * 1024;

async function extractText(mime: string, buf: Buffer): Promise<string | null> {
    try {
        if (mime === "application/pdf") {
            const mod: any = await import("pdf-parse");
            const parser = mod.default ?? mod;
            const r = await parser(buf);
            return typeof r?.text === "string" ? r.text : null;
        }
        if (mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
            const mammoth = await import("mammoth");
            const r = await mammoth.extractRawText({ buffer: buf });
            return r.value ?? null;
        }
        if (mime.startsWith("text/")) {
            return buf.toString("utf-8");
        }
    } catch (err) {
        console.warn("[chat/attachments] text extraction failed", { mime, err });
    }
    return null;
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("chat");
    if (denied) return denied;
    const session = await auth();
    if (!session?.user?.email) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const user = await getUserByEmail(session.user.email);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 401 });

    let form: FormData;
    try {
        form = await req.formData();
    } catch {
        return NextResponse.json({ error: "invalid_form" }, { status: 400 });
    }

    const threadId = String(form.get("threadId") || "");
    const file = form.get("file");
    if (!threadId || !(file instanceof File)) {
        return NextResponse.json({ error: "missing_fields" }, { status: 400 });
    }

    const thread = await getThread(user.id, threadId);
    if (!thread) return NextResponse.json({ error: "thread_not_found" }, { status: 404 });

    const mime = file.type || "application/octet-stream";
    if (!ALLOWED_MIME.has(mime)) {
        return NextResponse.json({ error: "mime_not_allowed", mime }, { status: 400 });
    }
    if (file.size > MAX_BYTES) {
        return NextResponse.json({ error: "too_large", maxBytes: MAX_BYTES }, { status: 400 });
    }

    const buf = Buffer.from(await file.arrayBuffer());

    let blobUrl: string;
    try {
        blobUrl = await uploadAttachment({
            userId: user.id,
            threadId,
            filename: file.name || "file",
            mime,
            data: buf,
        });
    } catch (err: any) {
        console.error("[chat/attachments] upload failed", err);
        return NextResponse.json({ error: "upload_failed", message: err?.message }, { status: 500 });
    }

    const extracted = await extractText(mime, buf);

    const attachment = await createAttachment(user.id, threadId, {
        blob_url: blobUrl,
        mime,
        size_bytes: file.size,
        original_filename: file.name || "file",
        extracted_text: extracted,
    });
    if (!attachment) return NextResponse.json({ error: "persist_failed" }, { status: 500 });

    const source = await addSource(user.id, threadId, "file", attachment.id, attachment.original_filename);

    return NextResponse.json({ attachment, source }, { status: 201 });
}
