import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { updateCatalogItem, softDeleteCatalogItem } from '@/shared/lib/db/projektscoping-client';
import { UpdateCatalogItemInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
    const parsed = UpdateCatalogItemInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const item = await updateCatalogItem(numId, parsed.data);
    if (!item) return NextResponse.json({ error: 'no changes' }, { status: 400 });
    return NextResponse.json({ item });
}

export async function DELETE(_: NextRequest, ctx: Ctx) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });
    await softDeleteCatalogItem(numId);
    return NextResponse.json({ ok: true });
}
