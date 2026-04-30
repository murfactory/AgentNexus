import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    getSwarmFullStateV2,
    getAgentRoles,
    getAgentSkills,
} from '@/shared/lib/db/swarm-v2-client';
import { updateSwarmStatus } from '@/shared/lib/db/swarm-client';
import { runSwarmV3 } from '@/features/swarm/lib/engine-v3';
import { getUserSkillsWithActiveVersion } from '@/shared/lib/db/swarm-v3-client';
import type {
    SwarmExecutionContext,
    InputValues,
    FlowGraph,
    FlowState,
} from '@/features/swarm/lib/types-v3';
import type {
    EffortLevel,
    ExecutionConfig,
} from '@/features/swarm/lib/types-v2';
import { getModelFor } from '@/shared/config/defaults';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/swarm/v2/[id]/resume
 * Restarts a paused workspace. The engine-loop terminated on the previous
 * pause-tick; we reconstruct the SwarmExecutionContext from DB-state and
 * fire `runSwarmV3` async so the loop picks up where it left off.
 */
export async function POST(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await ctx.params;
    const fullState = await getSwarmFullStateV2(id);
    if (!fullState) {
        return NextResponse.json({ error: 'Swarm not found.' }, { status: 404 });
    }
    const { workspace } = fullState;
    if (workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }
    if (workspace.status !== 'paused') {
        return NextResponse.json(
            { error: `Swarm ist nicht paused (aktueller Status: ${workspace.status}).` },
            { status: 400 },
        );
    }
    if (!workspace.flow_graph) {
        return NextResponse.json(
            { error: 'Workspace hat keinen flow_graph — Resume nicht möglich.' },
            { status: 400 },
        );
    }

    // Reset to running BEFORE firing the engine so the engine's first
    // pause-check sees 'running' and continues.
    await updateSwarmStatus(id, 'running');

    // ── Reconstruct execution context ─────────────
    const [roles, skills] = await Promise.all([
        getAgentRoles(session.user.email),
        getAgentSkills(session.user.email),
    ]);

    // Find the lead-coordinator from the existing agents (was set on initial
    // run by createAgentsFromFlowV3). Identified by the lead_coordinator
    // node's flow_node_id matching an agent.
    const leadNode = workspace.flow_graph.nodes.find((n) => n.type === 'lead_coordinator');
    const leadAgent = leadNode
        ? fullState.agents.find((a) => a.flow_node_id === leadNode.id)
        : null;

    const swarmCtx: SwarmExecutionContext = {
        swarmId: workspace.id,
        userId: session.user.email,
        mission: workspace.mission,
        // V2/V3 FlowGraph type bridge — see types-v2.ts header comment.
        // Identical at runtime; M2d will collapse the duplicated types.
        flowGraph: workspace.flow_graph as unknown as FlowGraph,
        flowState: workspace.flow_state as unknown as FlowState,
        inputValues: (workspace.input_values ?? {}) as InputValues,
        effortLevel: workspace.effort_level as EffortLevel,
        maxSpawnableAgents: workspace.max_spawnable_agents,
        maxIterations: workspace.max_iterations,
        executionConfig: (workspace.execution_config ?? {
            vcpu: 1,
            memory_gb: 2,
            timeout_seconds: 3600,
        }) as ExecutionConfig,
        // tile-ai-settings can override later in agent-executor; this is the
        // env-driven fallback used by every fresh swarm-create as well.
        modelId: getModelFor('agent'),
        gitRepoPath: workspace.git_repo_path,
        gitBranch: workspace.git_branch,
        agents: fullState.agents,
        roles,
        skills: await getUserSkillsWithActiveVersion(session.user.email).catch(() => skills),
        leadAgentId: leadAgent?.id ?? null,
    };

    // Fire-and-forget: engine runs in the background.
    runSwarmV3(swarmCtx).catch((err) => {
        console.error(`[Swarm V3 ${workspace.id}] Resume execution failed:`, err?.message);
    });

    return NextResponse.json({ ok: true });
}
