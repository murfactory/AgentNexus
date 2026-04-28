import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import {
    createSwarmWorkspaceV2,
    getAgentRoles,
    getAgentSkills,
} from '@/shared/lib/db/swarm-v2-client';
import { getSwarmWorkspaces } from '@/shared/lib/db/swarm-client';
import { runSwarmV3, initializeFlowState } from '@/features/swarm/lib/engine-v3';
import type {
    FlowGraph,
    EffortLevel,
    ExecutionConfig,
    SwarmExecutionContext,
} from '@/features/swarm/lib/types-v3';

export const runtime = 'nodejs';

/** GET /api/swarm/v2 — Liste aller Swarm-Workspaces des Users (für workspace-list UI) */
export async function GET() {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const workspaces = await getSwarmWorkspaces(session.user.email);
        return NextResponse.json({ workspaces });
    } catch (error: any) {
        console.error('Failed to list swarm workspaces:', error?.message);
        return NextResponse.json({ workspaces: [] });
    }
}

export async function POST(req: NextRequest) {
    const denied = await requireTileAccess('swarm');
    if (denied) return denied;

    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const {
            name,
            mission,
            flow_graph: flow_graph_in,
            effort_level,
            max_spawnable_agents,
            max_iterations,
            execution_config,
            git_repo_path,
            model_id,
            template_id,
            flow_template_id,
        } = await req.json() as {
            name: string;
            mission: string;
            flow_graph?: FlowGraph;
            effort_level?: EffortLevel;
            max_spawnable_agents?: number;
            max_iterations?: number;
            execution_config?: ExecutionConfig;
            git_repo_path?: string;
            model_id?: string;
            template_id?: string;
            flow_template_id?: string;
        };
        let flow_graph: FlowGraph | undefined = flow_graph_in;

        // ── Validation ────────────────────────────────
        if (!name || typeof name !== 'string') {
            return NextResponse.json({ error: 'name is required.' }, { status: 400 });
        }
        if (name.length > 200) {
            return NextResponse.json({ error: 'Name darf maximal 200 Zeichen lang sein.' }, { status: 400 });
        }
        if (!mission || typeof mission !== 'string') {
            return NextResponse.json({ error: 'mission is required.' }, { status: 400 });
        }
        if (mission.length > 10000) {
            return NextResponse.json({ error: 'Mission darf maximal 10.000 Zeichen lang sein.' }, { status: 400 });
        }
        // V3: wenn kein flow_graph mitgeschickt wird, lade Free-Form-Template aus DB
        if (!flow_graph?.nodes || flow_graph.nodes.length < 1) {
            const { getPool: getPoolForGraph } = await import('@/shared/lib/db/sql-client');
            const pool = await getPoolForGraph();
            const r = await pool.request().query(
                `SELECT TOP 1 flow_graph FROM SwarmTeamTemplates
                  WHERE name = 'Free-Form' AND created_by = 'system'`
            );
            const raw = r.recordset[0]?.flow_graph;
            if (raw) {
                try { flow_graph = JSON.parse(raw); } catch { /* fallthrough */ }
            }
        }
        if (!flow_graph?.nodes || flow_graph.nodes.length < 1) {
            return NextResponse.json({ error: 'flow_graph must contain at least 1 node.' }, { status: 400 });
        }

        // ── Defaults ──────────────────────────────────
        const effortLevel: EffortLevel = effort_level ?? 'standard';
        const maxSpawnableAgents = max_spawnable_agents ?? 5;
        const maxIterations = max_iterations ?? 3;
        const modelId = model_id ?? 'default';

        // ── V3: resolve template_id (accept both names; fallback to Free-Form) ──
        let resolvedTemplateId = template_id ?? flow_template_id ?? null;
        if (!resolvedTemplateId) {
            const { getPool } = await import('@/shared/lib/db/sql-client');
            const pool = await getPool();
            const r = await pool.request()
                .query(`SELECT TOP 1 id FROM SwarmTeamTemplates WHERE name = 'Free-Form' AND created_by = 'system'`);
            if (r.recordset[0]?.id) {
                resolvedTemplateId = r.recordset[0].id;
            }
        }

        // ── Create workspace ──────────────────────────
        const workspace = await createSwarmWorkspaceV2({
            userId: session.user.email,
            name,
            mission,
            flowGraph: flow_graph,
            flowTemplateId: resolvedTemplateId ?? undefined,
            effortLevel,
            maxSpawnableAgents,
            maxIterations,
            executionConfig: execution_config,
            gitRepoPath: git_repo_path,
            modelId,
        });

        // ── Load roles & skills in parallel ───────────
        const [roles, skills] = await Promise.all([
            getAgentRoles(session.user.email),
            getAgentSkills(session.user.email),
        ]);

        // ── Build execution context ───────────────────
        const flowState = initializeFlowState(flow_graph);
        const executionConfig: ExecutionConfig = execution_config ?? {
            vcpu: 1,
            memory_gb: 2,
            timeout_seconds: 3600,
        };

        const ctx: SwarmExecutionContext = {
            swarmId: workspace.id,
            userId: session.user.email,
            mission,
            flowGraph: flow_graph,
            flowState,
            inputValues: {},
            effortLevel,
            maxSpawnableAgents,
            maxIterations,
            executionConfig,
            modelId,
            gitRepoPath: git_repo_path ?? null,
            gitBranch: null,
            agents: [],
            roles,
            skills,
            leadAgentId: null,
        };

        // ── Fire-and-forget: launch graph engine ──────
        runSwarmV3(ctx).catch(err => {
            console.error(`[Swarm V3 ${workspace.id}] Background execution failed:`, err?.message);
        });

        return NextResponse.json({ workspace });
    } catch (error: any) {
        console.error('Failed to create V2 swarm:', error?.message);
        return NextResponse.json({
            error: 'Swarm V2 konnte nicht erstellt werden.',
            details: error?.message,
        }, { status: 500 });
    }
}
