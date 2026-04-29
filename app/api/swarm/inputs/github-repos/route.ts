import { NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { listFactoryRepos, resolveFactoryOrg } from '@/features/al-app-factory/lib/repo-source';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/swarm/inputs/github-repos
 * Bypass route for the Swarm GitHub-Repo-Picker. Delegates to the same
 * helper that AL-App-Factory uses, but only requires Swarm tile access.
 *
 * Returns minimal shape: { repos: [{ owner, name, fullName, defaultBranch }] }.
 */
export async function GET() {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const org = resolveFactoryOrg();
    try {
        const rows = await listFactoryRepos();
        const repos = rows.map((r) => ({
            owner: r.owner,
            name: r.name,
            fullName: r.fullName,
            defaultBranch: r.defaultBranch,
        }));
        return NextResponse.json({
            repos,
            _debug: {
                listLen: repos.length,
                org,
                hasTokenEnv: !!process.env.GH_AL_APP_FACTORY_TOKEN || !!process.env.GITHUB_TOKEN,
            },
        });
    } catch (error: any) {
        console.error('Failed to list GitHub repos for swarm picker:', error?.message);
        return NextResponse.json({
            repos: [],
            error: error?.message ?? 'Unknown error',
            _debug: { org, hasTokenEnv: !!process.env.GH_AL_APP_FACTORY_TOKEN || !!process.env.GITHUB_TOKEN },
        });
    }
}
