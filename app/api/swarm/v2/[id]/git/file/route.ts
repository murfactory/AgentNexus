import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { getSwarmFullStateV2 } from '@/shared/lib/db/swarm-v2-client';
import { getFileContent } from '@/shared/lib/git/swarm-git-service';

/**
 * GET /api/swarm/v2/[id]/git/file?path=<filePath>
 * Returns the content of a single file on the swarm's git branch.
 * The GitPanel calls this with a query parameter `path`.
 */
export async function GET(
    req: NextRequest,
    { params }: { params: Promise<{ id: string }> }
) {
    const denied = await requireTileAccess('factory');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: swarmId } = await params;

    const filePath = req.nextUrl.searchParams.get('path');
    if (!filePath) {
        return NextResponse.json({ error: 'Missing path parameter' }, { status: 400 });
    }

    const state = await getSwarmFullStateV2(swarmId);
    if (!state || state.workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const { git_repo_path, git_branch } = state.workspace;
    if (!git_repo_path || !git_branch) {
        return NextResponse.json({ error: 'Git not configured' }, { status: 400 });
    }

    try {
        const content = await getFileContent(git_repo_path, git_branch, filePath);
        return NextResponse.json({ content });
    } catch (error) {
        console.error('[git/file] Error fetching file content:', error);
        return NextResponse.json(
            { error: 'File not found or not readable' },
            { status: 404 }
        );
    }
}
