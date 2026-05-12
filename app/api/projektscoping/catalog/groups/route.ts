import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { requireAdmin } from '@/shared/lib/auth/admin-guard';
import { createCatalogGroup } from '@/shared/lib/db/projektscoping-client';
import { CreateCatalogGroupInput } from '@/features/projektscoping/lib/schemas';

export async function POST(req: NextRequest) {
    const tile = await requireTileAccess('projektscoping'); if (tile) return tile;
    const admin = await requireAdmin();                     if (admin) return admin;
    const parsed = CreateCatalogGroupInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    const group = await createCatalogGroup(parsed.data);
    return NextResponse.json({ group }, { status: 201 });
}
