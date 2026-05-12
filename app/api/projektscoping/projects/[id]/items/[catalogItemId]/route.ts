import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { upsertScopingProjectItem } from '@/shared/lib/db/projektscoping-client';
import { UpdateProjectItemInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string; catalogItemId: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id, catalogItemId } = await ctx.params;
    const numId = Number(id);
    const numCatalogItemId = Number(catalogItemId);
    if (!Number.isFinite(numId) || !Number.isFinite(numCatalogItemId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const parsed = UpdateProjectItemInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const item = await upsertScopingProjectItem({
        scoping_project_id: numId,
        catalog_item_id: numCatalogItemId,
        ...parsed.data,
    });
    return NextResponse.json({ item });
}
