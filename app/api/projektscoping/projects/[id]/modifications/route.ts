import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    insertScopingProjectModification,
    listScopingProjectModifications,
} from '@/shared/lib/db/projektscoping-client';
import { CreateModificationInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await ctx.params;
    const projectId = Number(id);
    if (!Number.isFinite(projectId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });

    const modifications = await listScopingProjectModifications(projectId);
    return NextResponse.json({ modifications });
}

export async function POST(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await ctx.params;
    const projectId = Number(id);
    if (!Number.isFinite(projectId)) return NextResponse.json({ error: 'bad id' }, { status: 400 });

    const parsed = CreateModificationInput.safeParse(await req.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

    const modId = await insertScopingProjectModification(projectId, {
        name: parsed.data.name,
        type: parsed.data.type,
        days: parsed.data.days,
        description: parsed.data.description ?? null,
    });

    const all = await listScopingProjectModifications(projectId);
    const modification = all.find(m => m.id === modId);
    return NextResponse.json({ modification });
}
