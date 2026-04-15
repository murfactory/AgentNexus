import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { getSwarmFullStateV2 } from '@/shared/lib/db/swarm-v2-client';
import { getCommitLog } from '@/shared/lib/git/swarm-git-service';

/**
 * GET /api/swarm/v2/[id]/git/log
 * Returns the commit log for the swarm's git branch.
 */
export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const denied = await requireTileAccess('factory');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: swarmId } = await params;

    const state = await getSwarmFullStateV2(swarmId);
    if (!state || state.workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const { git_repo_path, git_branch } = state.workspace;
    if (!git_repo_path || !git_branch) {
        return NextResponse.json({ commits: [] });
    }

    try {
        const commits = await getCommitLog(git_repo_path, git_branch);
        return NextResponse.json({ commits });
    } catch (error) {
        console.error('[git/log] Error fetching commit log:', error);
        return NextResponse.json({ commits: [] });
    }
}
