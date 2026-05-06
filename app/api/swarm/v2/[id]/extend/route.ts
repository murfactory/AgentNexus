import { NextRequest, NextResponse } from 'next/server';
import { auth } from '@/auth';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import {
    getSwarmFullStateV2,
    getAgentRoles,
    getAgentSkills,
} from '@/shared/lib/db/swarm-v2-client';
import { updateSwarmStatus, updateSwarmAgent } from '@/shared/lib/db/swarm-client';
import { runSwarmV3 } from '@/features/swarm/lib/engine-v3';
import { getUserSkillsWithActiveVersion, addOperatorMessage } from '@/shared/lib/db/swarm-v3-client';
import { getPool } from '@/shared/lib/db/sql-client';
import sql from 'mssql';
import type {
    SwarmExecutionContext,
    InputValues,
    FlowGraph,
    FlowState,
} from '@/features/swarm/lib/types-v3';
import type { EffortLevel, ExecutionConfig } from '@/features/swarm/lib/types-v2';
import { getModelFor } from '@/shared/config/defaults';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/swarm/v2/[id]/extend
 *
 * Continuation nach completed/paused: User gibt einen Folge-Auftrag, Lead-Coord
 * wacht auf, läuft weiter im selben Workspace (statt neuem Workspace +
 * verlorener History).
 *
 * Body: { additionalMission: string }
 *
 * Steps:
 * 1. Setze workspace.status='running' + finished_at=NULL
 * 2. Setze Lead-Agent.status='idle' (sonst läuft Engine-Loop "alle done"-Check
 *    sofort durch)
 * 3. Reset lead-coord-FlowNode-State auf 'ready'
 * 4. Schreibe Operator-Message mit target_type='lead' + content=additionalMission
 *    (Lead sieht das im nächsten Tick als [User-Direct-Message-To-Lead])
 * 5. Reconstruct ctx (wie resume) und fire runSwarmV3 fire-and-forget
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await ctx.params;
    const body = await req.json() as { additionalMission?: string };
    const additionalMission = (body.additionalMission ?? '').trim();
    if (!additionalMission) {
        return NextResponse.json({ error: 'additionalMission is required.' }, { status: 400 });
    }
    if (additionalMission.length > 5000) {
        return NextResponse.json({ error: 'Mission too long (max 5000).' }, { status: 400 });
    }

    const fullState = await getSwarmFullStateV2(id);
    if (!fullState) {
        return NextResponse.json({ error: 'Swarm not found.' }, { status: 404 });
    }
    const { workspace } = fullState;
    if (workspace.user_id !== session.user.email) {
        return NextResponse.json({ error: 'Forbidden.' }, { status: 403 });
    }
    if (!['completed', 'paused', 'failed'].includes(workspace.status)) {
        return NextResponse.json(
            { error: `Swarm muss completed/paused/failed sein für Extend (aktuell: ${workspace.status}). Während running einfach Operator-Console nutzen.` },
            { status: 400 },
        );
    }
    if (!workspace.flow_graph) {
        return NextResponse.json({ error: 'Workspace hat keinen flow_graph.' }, { status: 400 });
    }

    const leadNode = workspace.flow_graph.nodes.find((n) => n.type === 'lead_coordinator');
    const leadAgent = leadNode
        ? fullState.agents.find((a) => a.flow_node_id === leadNode.id)
        : null;
    if (!leadAgent || !leadNode) {
        return NextResponse.json({ error: 'Kein Lead-Coordinator im Workspace gefunden.' }, { status: 400 });
    }

    // 1. workspace zurück auf running, finished_at räumen
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query(`
            UPDATE SwarmWorkspaces
               SET status='running', finished_at=NULL, updated_at=GETUTCDATE()
             WHERE id=@id
        `);

    // 2. Lead-Agent zurück auf idle damit der Engine-Tick ihn wieder picked
    await updateSwarmAgent(leadAgent.id, {
        status: 'idle',
        current_task: null,
        last_activity: new Date().toISOString(),
    });

    // 3. lead-flow-node-state auf ready (sonst bleibt er auf 'completed' und
    //    findReadyNodes ignoriert ihn). flow_state ist NVARCHAR(MAX) JSON.
    const flowState = workspace.flow_state as FlowState | null;
    if (flowState?.node_states?.[leadNode.id]) {
        flowState.node_states[leadNode.id].status = 'ready';
        flowState.node_states[leadNode.id].completed_at = null;
        await pool.request()
            .input('id', sql.UniqueIdentifier, id)
            .input('fs', sql.NVarChar, JSON.stringify(flowState))
            .query(`UPDATE SwarmWorkspaces SET flow_state=@fs WHERE id=@id`);
    }

    // 4. Operator-Message für Lead
    await addOperatorMessage({
        swarmId: id,
        fromUserId: session.user.email,
        targetType: 'lead',
        toAgentId: null,
        channelId: null,
        content: `Folge-Auftrag vom Operator: ${additionalMission}`,
    });

    // 5. ctx + fire engine
    const [roles, skills] = await Promise.all([
        getAgentRoles(session.user.email),
        getAgentSkills(session.user.email),
    ]);

    const swarmCtx: SwarmExecutionContext = {
        swarmId: workspace.id,
        userId: session.user.email,
        mission: workspace.mission,
        flowGraph: workspace.flow_graph as unknown as FlowGraph,
        flowState: flowState as unknown as FlowState,
        inputValues: (workspace.input_values ?? {}) as InputValues,
        effortLevel: workspace.effort_level as EffortLevel,
        maxSpawnableAgents: workspace.max_spawnable_agents,
        maxIterations: workspace.max_iterations,
        executionConfig: (workspace.execution_config ?? {
            vcpu: 1, memory_gb: 2, timeout_seconds: 3600,
        }) as ExecutionConfig,
        modelId: getModelFor('agent'),
        gitRepoPath: workspace.git_repo_path,
        gitBranch: workspace.git_branch,
        // Lead muss nach dem updateSwarmAgent oben aktuell als 'idle' geliefert
        // werden — der fullState ist von vor dem Update. Wir patchen lokal.
        agents: fullState.agents.map(a =>
            a.id === leadAgent.id ? { ...a, status: 'idle', last_activity: new Date().toISOString() } : a
        ),
        roles,
        skills: await getUserSkillsWithActiveVersion(session.user.email).catch(() => skills),
        leadAgentId: leadAgent.id,
    };

    runSwarmV3(swarmCtx).catch((err) => {
        console.error(`[Swarm V3 ${workspace.id}] Extend execution failed:`, err?.message);
    });

    return NextResponse.json({ ok: true });
}
