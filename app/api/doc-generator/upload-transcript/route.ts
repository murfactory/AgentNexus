// app/api/doc-generator/upload-transcript/route.ts
import { NextRequest, NextResponse } from "next/server";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { loadCustomerAccess } from "@/shared/lib/auth/customer-access";
import { parseTranscriptInput } from "@/features/knowledge/lib/ingestion/transcript-parser";
import { insertTranscript, type TranscriptSourceType } from "@/shared/lib/db/transcripts-client";
import { getCustomerBySlug } from "@/shared/lib/db/customers-client";
import { ingestTranscript } from "@/shared/lib/ingestion/transcript-ingest";
import { MEETING_TRANSCRIPTS_SHARED_INDEX } from "@/shared/lib/azure/transcript-index-schema";

const MAX_INLINE_TOKENS = 8000;

function approxTokens(s: string): number {
    return Math.ceil(s.length / 3.5);
}

function inferSourceType(filename: string | null, declared: string | null): TranscriptSourceType {
    const lower = (filename ?? "").toLowerCase();
    if (lower.endsWith(".vtt")) return "vtt";
    if (lower.endsWith(".docx")) return "docx";
    if (lower.endsWith(".md")) return "md";
    if (declared && ["vtt", "docx", "md", "paste"].includes(declared)) return declared as TranscriptSourceType;
    return "paste";
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    const access = await loadCustomerAccess();
    if (!access.ok) return access.response;

    const ct = req.headers.get("content-type") ?? "";
    let persist = false;
    let title = "";
    let customer_slug: string | null = null;
    let occurred_at: string | null = null;
    let source_type: TranscriptSourceType = "paste";
    let original_filename: string | null = null;
    let buffer: Buffer | null = null;
    let raw_text = "";

    if (ct.includes("multipart/form-data")) {
        const fd = await req.formData();
        persist = String(fd.get("persist") ?? "true") === "true";
        title = String(fd.get("title") ?? "");
        const cs = fd.get("customer_slug");
        customer_slug = cs === null || cs === "" ? null : String(cs);
        const occ = fd.get("occurred_at");
        occurred_at = occ === null || occ === "" ? null : String(occ);
        const declaredType = fd.get("source_type") ? String(fd.get("source_type")) : null;
        const file = fd.get("file") as File | null;
        if (file) {
            original_filename = file.name;
            buffer = Buffer.from(await file.arrayBuffer());
            source_type = inferSourceType(file.name, declaredType);
            if (source_type !== "docx") raw_text = buffer.toString("utf8");
        } else {
            raw_text = String(fd.get("raw_text") ?? "");
            source_type = inferSourceType(null, declaredType);
        }
    } else {
        const body = await req.json();
        persist = body.persist !== false;
        title = body.title ?? "";
        customer_slug = body.customer_slug ?? null;
        occurred_at = body.occurred_at ?? null;
        source_type = inferSourceType(null, body.source_type ?? null);
        raw_text = body.raw_text ?? "";
    }

    if (!raw_text && !buffer) {
        return NextResponse.json({ error: "raw_text or file required" }, { status: 400 });
    }

    // ── Persist path ────────────────────────────────────────────────────────
    if (persist) {
        if (!title.trim()) return NextResponse.json({ error: "title required" }, { status: 400 });

        let index_name: string;
        if (customer_slug === null) {
            index_name = MEETING_TRANSCRIPTS_SHARED_INDEX;
        } else {
            const customer = await getCustomerBySlug(customer_slug);
            if (!customer) return NextResponse.json({ error: `customer '${customer_slug}' not found` }, { status: 404 });
            const allowed =
                access.ctx.isAdmin ||
                access.ctx.allowed === "*" ||
                (access.ctx.allowed as string[]).includes(customer_slug);
            if (!allowed) return NextResponse.json({ error: `Access denied to '${customer_slug}'` }, { status: 403 });
            index_name = customer.primary_index;
        }

        // For DOCX uploads we need the parsed text in the row; for vtt/md/paste raw_text already holds it.
        let storedRawText = raw_text;
        if (source_type === "docx" && buffer) {
            const parsed = await parseTranscriptInput({ source_type: "docx", buffer });
            storedRawText = parsed.rawText;
        }

        const { id } = await insertTranscript({
            title,
            customer_slug,
            index_name,
            occurred_at,
            source_type,
            original_filename,
            raw_text: storedRawText,
            uploaded_by: access.ctx.email,
        });
        void ingestTranscript(id).catch((e) =>
            console.error(`[upload-transcript proxy] ingest failed for ${id}:`, e)
        );
        return NextResponse.json({ persist: true, transcript_id: id, status: "pending" }, { status: 202 });
    }

    // ── Inline path (no persist) ────────────────────────────────────────────
    const parsed = await parseTranscriptInput({
        source_type,
        text: raw_text || undefined,
        buffer: buffer ?? undefined,
    });
    const text = parsed.rawText;
    const tokens = approxTokens(text);
    if (tokens > MAX_INLINE_TOKENS) {
        return NextResponse.json(
            {
                error: `Datei zu groß für Inline-Inject (${tokens} Tokens, max ${MAX_INLINE_TOKENS}). Bitte als persistentes Transcript hochladen.`,
            },
            { status: 413 }
        );
    }
    return NextResponse.json({
        persist: false,
        rawText: text,
        tokens,
        name: original_filename ?? title ?? "inline.txt",
    });
}
