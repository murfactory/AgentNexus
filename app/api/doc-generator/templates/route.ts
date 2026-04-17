import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { listTemplates, createTemplate } from "@/features/doc-generator/lib/template-client";
import { validatePlaceholders } from "@/features/doc-generator/lib/placeholder-schema";
import type { DocumentType, TemplateCreateRequest } from "@/features/doc-generator/lib/types";

export const runtime = "nodejs";

/**
 * GET /api/doc-generator/templates
 * Returns active templates. Any doc-generator user can list.
 * The VARBINARY template_file is not included in the list response.
 */
export async function GET() {
    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    const templates = await listTemplates(false);
    return NextResponse.json(templates);
}

/**
 * POST /api/doc-generator/templates
 * Admin-only. Body: { name, documentType, fileBase64, fileName, placeholders }
 */
export async function POST(req: NextRequest) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const session = await auth();
    const createdBy = session?.user?.email ?? "unknown";

    let body: TemplateCreateRequest;
    try {
        body = await req.json() as TemplateCreateRequest;
    } catch {
        return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
    }

    if (typeof body.name !== "string" || body.name.trim().length === 0) {
        return NextResponse.json({ error: "name is required" }, { status: 400 });
    }
    const docType: DocumentType = body.documentType;
    if (docType !== "brd" && docType !== "svd") {
        return NextResponse.json({ error: "documentType must be 'brd' or 'svd'" }, { status: 400 });
    }
    if (typeof body.fileBase64 !== "string" || body.fileBase64.length === 0) {
        return NextResponse.json({ error: "fileBase64 is required" }, { status: 400 });
    }
    if (typeof body.fileName !== "string" || !body.fileName.toLowerCase().endsWith(".docx")) {
        return NextResponse.json({ error: "fileName must end with .docx" }, { status: 400 });
    }

    const placeholderErrors = validatePlaceholders(body.placeholders);
    if (placeholderErrors.length > 0) {
        return NextResponse.json({ error: "invalid placeholders", details: placeholderErrors }, { status: 400 });
    }

    let fileBuffer: Buffer;
    try {
        fileBuffer = Buffer.from(body.fileBase64, "base64");
    } catch {
        return NextResponse.json({ error: "fileBase64 is not valid base64" }, { status: 400 });
    }
    if (fileBuffer.length === 0) {
        return NextResponse.json({ error: "decoded file is empty" }, { status: 400 });
    }

    const created = await createTemplate({
        name: body.name.trim(),
        documentType: docType,
        fileBuffer,
        fileName: body.fileName,
        placeholders: body.placeholders,
        createdBy,
    });

    return NextResponse.json(created, { status: 201 });
}
