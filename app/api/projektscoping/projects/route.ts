import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { listScopingProjects, createScopingProject } from '@/shared/lib/db/projektscoping-client';
import { CreateProjectInput } from '@/features/projektscoping/lib/schemas';

export async function GET(req: NextRequest) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const status = req.nextUrl.searchParams.get('status');
    const filter: 'active' | 'archived' = status === 'archived' ? 'archived' : 'active';
    const projects = await listScopingProjects(filter);
    return NextResponse.json({ projects });
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess('projektscoping');
    if (denied) return denied;

    const session = await auth();
    const email = session?.user?.email;
    if (!email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const parsed = CreateProjectInput.safeParse(await req.json());
    if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
    }

    const project = await createScopingProject({
        name: parsed.data.name,
        description: parsed.data.description ?? null,
        region: parsed.data.region,
        created_by: email,
    });
    return NextResponse.json({ project }, { status: 201 });
}
