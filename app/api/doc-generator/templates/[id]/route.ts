import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/shared/lib/auth/admin-guard";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";
import { getTemplate, getTemplateFileBuffer, updateTemplate, deleteTemplate } from "@/features/doc-generator/lib/template-client";
import { validatePlaceholders } from "@/features/doc-generator/lib/placeholder-schema";
import type { Placeholder } from "@/features/doc-generator/lib/types";

export const runtime = "nodejs";

interface RouteContext {
    params: Promise<{ id: string }>;
}

/**
 * GET /api/doc-generator/templates/[id]
 * Returns metadata for any doc-generator user.
 * Query param ?file=1 streams the .docx binary (admin-only).
 */
export async function GET(req: NextRequest, ctx: RouteContext) {
    const { id } = await ctx.params;
    const wantFile = req.nextUrl.searchParams.get("file") === "1";

    if (wantFile) {
        const denied = await requireAdmin();
        if (denied) return denied;

        const buffer = await getTemplateFileBuffer(id);
        if (!buffer) return NextResponse.json({ error: "not found" }, { status: 404 });

        const template = await getTemplate(id);
        const fileName = template?.fileName ?? "template.docx";

        return new NextResponse(new Uint8Array(buffer), {
            status: 200,
            headers: {
                "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                "Content-Disposition": `attachment; filename="${fileName}"`,
            },
        });
    }

    const denied = await requireTileAccess("doc-generator");
    if (denied) return denied;

    const template = await getTemplate(id);
    if (!template || !template.isActive) {
        return NextResponse.json({ error: "not found" }, { status: 404 });
    }
    return NextResponse.json(template);
}

/**
 * PATCH /api/doc-generator/templates/[id]
 * Admin-only. Body: { name?, placeholders?, isActive? }
 */
export async function PATCH(req: NextRequest, ctx: RouteContext) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const { id } = await ctx.params;

    let body: { name?: string; placeholders?: Placeholder[]; isActive?: boolean };
    try {
        body = await req.json();
    } catch {
        return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
    }

    if (body.placeholders !== undefined) {
        const errs = validatePlaceholders(body.placeholders);
        if (errs.length > 0) {
            return NextResponse.json({ error: "invalid placeholders", details: errs }, { status: 400 });
        }
    }

    const updated = await updateTemplate(id, {
        name: body.name?.trim(),
        placeholders: body.placeholders,
        isActive: body.isActive,
    });
    if (!updated) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json(updated);
}

/**
 * DELETE /api/doc-generator/templates/[id]
 * Admin-only. Soft-delete (is_active = 0).
 */
export async function DELETE(_req: NextRequest, ctx: RouteContext) {
    const denied = await requireAdmin();
    if (denied) return denied;

    const { id } = await ctx.params;
    const ok = await deleteTemplate(id);
    if (!ok) return NextResponse.json({ error: "not found" }, { status: 404 });
    return NextResponse.json({ success: true });
}
