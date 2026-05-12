import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { createCatalogSection } from '@/shared/lib/db/projektscoping-client';
import { CreateCatalogSectionInput } from '@/features/projektscoping/lib/schemas';

export async function POST(req: NextRequest) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const parsed = CreateCatalogSectionInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const section = await createCatalogSection(parsed.data);
    return NextResponse.json({ section }, { status: 201 });
}
