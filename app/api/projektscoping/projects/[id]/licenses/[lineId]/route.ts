import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    updateScopingProjectLicense,
    deleteScopingProjectLicense,
    listScopingProjectLicenses,
} from '@/shared/lib/db/projektscoping-client';
import { UpdateLicenseInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string; lineId: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id, lineId } = await ctx.params;
    const projectId = Number(id);
    const lid = Number(lineId);
    if (!Number.isFinite(projectId) || !Number.isFinite(lid)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const parsed = UpdateLicenseInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    await updateScopingProjectLicense(projectId, lid, parsed.data);

    const lines = await listScopingProjectLicenses(projectId);
    const license = lines.find(l => l.id === lid);
    if (!license) return NextResponse.json({ error: 'not found' }, { status: 404 });
    return NextResponse.json({ license });
}

export async function DELETE(_req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id, lineId } = await ctx.params;
    const projectId = Number(id);
    const lid = Number(lineId);
    if (!Number.isFinite(projectId) || !Number.isFinite(lid)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    await deleteScopingProjectLicense(projectId, lid);
    return NextResponse.json({ ok: true });
}
