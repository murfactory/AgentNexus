import { NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { getScopingProject, getCatalogTree } from '@/shared/lib/db/projektscoping-client';
import { mergeCatalogWithState } from '@/features/projektscoping/lib/catalog-merge';
import { assembleBuildInput } from '@/features/projektscoping/lib/export/build-input';
import { buildPptx } from '@/features/projektscoping/lib/export/pptx-builder';

// This route uses pptxgenjs (Node-only) — force Node.js runtime and disable
// static optimisation so the handler always executes server-side.
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const { id } = await params;
    const projectId = Number(id);
    if (!Number.isFinite(projectId)) {
        return NextResponse.json({ error: 'bad id' }, { status: 400 });
    }

    const detail = await getScopingProject(projectId);
    if (!detail) {
        return NextResponse.json({ error: 'not found' }, { status: 404 });
    }

    const flat = await getCatalogTree(detail.project.region, false, false);
    const merged = mergeCatalogWithState(flat, detail.items);
    const input = assembleBuildInput(detail, merged);

    let buf: Buffer;
    try {
        buf = await buildPptx(input);
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return NextResponse.json({ error: 'export failed', detail: msg }, { status: 500 });
    }

    const slug = detail.project.name.replace(/[^a-zA-Z0-9]/g, '_');
    return new NextResponse(new Uint8Array(buf), {
        status: 200,
        headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
            'Content-Disposition': `attachment; filename="Scoping_${slug}.pptx"`,
        },
    });
}
