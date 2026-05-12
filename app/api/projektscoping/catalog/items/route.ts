import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { createCatalogItem } from '@/shared/lib/db/projektscoping-client';
import { CreateCatalogItemInput } from '@/features/projektscoping/lib/schemas';

export async function POST(req: NextRequest) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const parsed = CreateCatalogItemInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const item = await createCatalogItem({
        ...parsed.data,
        description: parsed.data.description ?? null,
    });
    return NextResponse.json({ item }, { status: 201 });
}
