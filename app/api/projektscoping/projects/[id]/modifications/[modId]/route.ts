import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    updateScopingProjectModification,
    deleteScopingProjectModification,
    listScopingProjectModifications,
} from '@/shared/lib/db/projektscoping-client';
import { UpdateModificationInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string; modId: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id, modId } = await ctx.params;
    const projectId = Number(id);
    const mid = Number(modId);
    if (!Number.isFinite(projectId) || !Number.isFinite(mid)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const parsed = UpdateModificationInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    await updateScopingProjectModification(projectId, mid, parsed.data);

    const all = await listScopingProjectModifications(projectId);
    const modification = all.find(m => m.id === mid);
    if (!modification) return NextResponse.json({ error: 'not found' }, { status: 404 });
    return NextResponse.json({ modification });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id, modId } = await ctx.params;
    const projectId = Number(id);
    const mid = Number(modId);
    if (!Number.isFinite(projectId) || !Number.isFinite(mid)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    await deleteScopingProjectModification(projectId, mid);
    return NextResponse.json({ ok: true });
}
