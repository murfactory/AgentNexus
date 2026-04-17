import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { parseTemplate } from "@/features/doc-generator/lib/template-parser";
import type { TemplateParseResponse } from "@/features/doc-generator/lib/types";

export const runtime = "nodejs";

const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * POST /api/doc-generator/templates/parse
 * Accepts multipart/form-data with field "file" (.docx).
 * Returns { success, detectedKeys } or { success: false, error }.
 */
export async function POST(req: NextRequest): Promise<NextResponse<TemplateParseResponse>> {
    const denied = await requireAdmin();
    if (denied) return denied as unknown as NextResponse<TemplateParseResponse>;

    try {
        const form = await req.formData();
        const file = form.get("file");

        if (!(file instanceof File)) {
            return NextResponse.json({ success: false, error: "file field missing or not a file" }, { status: 400 });
        }
        if (!file.name.toLowerCase().endsWith(".docx")) {
            return NextResponse.json({ success: false, error: "only .docx accepted" }, { status: 400 });
        }
        if (file.size === 0) {
            return NextResponse.json({ success: false, error: "file is empty" }, { status: 400 });
        }
        if (file.size > MAX_BYTES) {
            return NextResponse.json({ success: false, error: `file too large (max ${MAX_BYTES} bytes)` }, { status: 400 });
        }

        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const parsed = parseTemplate(buffer);

        return NextResponse.json({
            success: true,
            detectedKeys: parsed.topLevelKeys,
            detectedLoops: parsed.loops,
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Parse failed";
        console.error("[doc-generator/templates/parse] error:", err);
        return NextResponse.json({ success: false, error: message }, { status: 500 });
    }
}
