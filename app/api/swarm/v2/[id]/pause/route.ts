import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { getSwarmWorkspace, updateSwarmStatus } from '@/shared/lib/db/swarm-client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/swarm/v2/[id]/pause
 * Sets workspace.status='paused'. The engine-loop sees this on its next
 * pause-check tick and returns cleanly. Resume via /resume.
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await ctx.params;
    const workspace = await getSwarmWorkspace(id);
    if (!workspace) {
        return NextResponse.json({ error: 'Swarm not found.' }, { status: 404 });
    }
    if (workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }
    if (workspace.status !== 'running') {
        return NextResponse.json(
            { error: `Swarm ist nicht running (aktueller Status: ${workspace.status}).` },
            { status: 400 },
        );
    }

    await updateSwarmStatus(id, 'paused');
    return NextResponse.json({ ok: true });
}
