import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { listProposedSkillVersionsForUser } from '@/shared/lib/db/swarm-v3-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/swarm/skill-learnings
 * List all open `proposed` SkillVersions owned by the current user.
 * Each row carries `skill_name` + `current_active_snippet` so the inbox
 * can render a diff card without a follow-up request.
 */
export async function GET() {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const versions = await listProposedSkillVersionsForUser(session.user.email);
        return NextResponse.json({ versions });
    } catch (error: any) {
        console.error('Failed to list proposed skill versions:', error?.message);
        return NextResponse.json({ error: error?.message }, { status: 500 });
    }
}
