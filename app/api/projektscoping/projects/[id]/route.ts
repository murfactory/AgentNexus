import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    getScopingProject,
    updateScopingProjectHeader,
    archiveScopingProject,
} from '@/shared/lib/db/projektscoping-client';
import { UpdateProjectHeaderInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const result = await getScopingProject(numId);
    if (!result) return NextResponse.json({ error: 'not found' }, { status: 404 });
    return NextResponse.json(result);
}

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const parsed = UpdateProjectHeaderInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    await updateScopingProjectHeader(numId, parsed.data);
    return NextResponse.json({ ok: true });
}

export async function DELETE(_: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await ctx.params;
    const numId = Number(id);
    if (!Number.isFinite(numId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    await archiveScopingProject(numId);
    return NextResponse.json({ ok: true });
}
