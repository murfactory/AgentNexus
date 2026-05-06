import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { rejectSkillVersion, getSkillVersionOwner } from '@/shared/lib/db/swarm-v3-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/swarm/skill-learnings/[id]/reject
 * Mark a `proposed` skill-version as `rejected`. The reject's
 * `approved_at` doubles as the cool-off anchor — no new proposals for
 * COOLDOWN_DAYS (see learning-capture.ts).
 *
 * Ownership-check: the parent skill must be owned by the current user.
 */
export async function POST(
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

        const result = await rejectSkillVersion(id, session.user.email);
        if (!result) {
            return NextResponse.json(
                { error: 'Version not in proposed state or not found' },
                { status: 409 },
            );
        }
        return NextResponse.json({ version: result });
    } catch (error: any) {
        console.error('Failed to reject skill version:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
