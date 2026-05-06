import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { getSkillVersion, getSkillVersionOwner } from '@/shared/lib/db/swarm-v3-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/swarm/skill-learnings/[id]
 * Detail of one SkillVersion with both old (active) and new (proposed)
 * snippet for diff rendering. 403 when the version's parent skill does
 * not belong to the current user.
 */
export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> },
) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const { id } = await params;
        const owner = await getSkillVersionOwner(id);
        if (owner === null) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }
        if (owner !== session.user.email) {
            return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }

        const version = await getSkillVersion(id);
        if (!version) {
            return NextResponse.json({ error: 'Not found' }, { status: 404 });
        }
        return NextResponse.json({ version });
    } catch (error: any) {
        console.error('Failed to fetch skill version:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
