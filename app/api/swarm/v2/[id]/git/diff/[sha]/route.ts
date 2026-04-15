import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { getSwarmFullStateV2 } from '@/shared/lib/db/swarm-v2-client';
import { getDiff } from '@/shared/lib/git/swarm-git-service';

/**
 * GET /api/swarm/v2/[id]/git/diff/[sha]
 * Returns the diff for a specific commit (sha~1..sha).
 * The GitPanel calls this to show the diff when expanding a commit.
 */
export async function GET(
    _req: NextRequest,
    { params }: { params: Promise<{ id: string; sha: string }> }
) {
    const denied = await requireTileAccess('factory');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: swarmId, sha } = await params;

    const state = await getSwarmFullStateV2(swarmId);
    if (!state || state.workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const { git_repo_path } = state.workspace;
    if (!git_repo_path) {
        return NextResponse.json({ files: [] });
    }

    try {
        // Diff the commit against its parent
        const rawDiff = await getDiff(git_repo_path, `${sha}~1`, sha);

        // Parse the raw diff into per-file patches for the GitPanel
        const files = parseDiff(rawDiff);
        return NextResponse.json({ files });
    } catch (error) {
        console.error('[git/diff] Error fetching diff:', error);
        return NextResponse.json({ files: [] });
    }
}

/**
 * Parse a raw unified diff string into an array of { path, patch } objects.
 */
function parseDiff(rawDiff: string): Array<{ path: string; patch: string }> {
    if (!rawDiff.trim()) return [];

    const files: Array<{ path: string; patch: string }> = [];
    // Split on diff headers
    const parts = rawDiff.split(/^diff --git /m).filter(Boolean);

    for (const part of parts) {
        // First line: a/path b/path
        const headerEnd = part.indexOf('\n');
        const header = part.slice(0, headerEnd);
        const bMatch = header.match(/b\/(.+)$/);
        const path = bMatch ? bMatch[1] : header;
        const patch = part.slice(headerEnd + 1);
        files.push({ path, patch });
    }

    return files;
}
