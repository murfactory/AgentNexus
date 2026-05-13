import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { upsertScopingProjectSection } from '@/shared/lib/db/projektscoping-client';
import { UpdateProjectSectionInput } from '@/features/projektscoping/lib/schemas';

type Ctx = { params: Promise<{ id: string; catalogSectionId: string }> };

export async function PATCH(req: NextRequest, ctx: Ctx) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id, catalogSectionId } = await ctx.params;
    const projectId = Number(id);
    const sectionId = Number(catalogSectionId);
    if (!Number.isFinite(projectId) || !Number.isFinite(sectionId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const parsed = UpdateProjectSectionInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    await upsertScopingProjectSection({
        scoping_project_id: projectId,
        catalog_section_id: sectionId,
        adjustment: parsed.data.adjustment,
    });

    return NextResponse.json({ ok: true });
}
