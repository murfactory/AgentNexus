import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import { getSwarmFullStateV2, getCodeExecutions } from '@/shared/lib/db/swarm-v2-client';

/**
 * GET /api/swarm/v2/[id]/executions
 * Returns code executions for the swarm, with optional filters.
 * Query params: agent_id, task_id, language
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

    // Verify ownership
    const state = await getSwarmFullStateV2(swarmId);
    if (!state || state.workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    // Build filters from query params
    const agentId = req.nextUrl.searchParams.get('agent_id') || undefined;
    const taskId = req.nextUrl.searchParams.get('task_id') || undefined;
    const language = req.nextUrl.searchParams.get('language') || undefined;

    try {
        const executions = await getCodeExecutions(swarmId, {
            agent_id: agentId,
            task_id: taskId,
            language,
        });
        return NextResponse.json({ executions });
    } catch (error) {
        console.error('[executions] Error fetching executions:', error);
        return NextResponse.json({ executions: [] });
    }
}
