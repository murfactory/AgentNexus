import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { updateCatalogSection, softDeleteCatalogSection } from '@/shared/lib/db/projektscoping-client';
import { UpdateCatalogSectionInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
    const parsed = UpdateCatalogSectionInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const section = await updateCatalogSection(numId, parsed.data);
    if (!section) return NextResponse.json({ error: 'no changes' }, { status: 400 });
    return NextResponse.json({ section });
}

export async function DELETE(_: NextRequest, ctx: Ctx) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
    await softDeleteCatalogSection(numId);
    return NextResponse.json({ ok: true });
}
