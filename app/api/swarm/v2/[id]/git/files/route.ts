import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { getSwarmFullStateV2 } from '@/shared/lib/db/swarm-v2-client';
import { getFileTree } from '@/shared/lib/git/swarm-git-service';

/**
 * GET /api/swarm/v2/[id]/git/files
 * Returns the file tree for the swarm's git branch.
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
        return NextResponse.json({ files: [] });
    }

    try {
        const filePaths = await getFileTree(git_repo_path, git_branch);
        // Map to the shape the GitPanel expects: { path, type }
        const files = filePaths.map(p => ({ path: p, type: 'file' as const }));
        return NextResponse.json({ files });
    } catch (error) {
        console.error('[git/files] Error fetching file tree:', error);
        return NextResponse.json({ files: [] });
    }
}
