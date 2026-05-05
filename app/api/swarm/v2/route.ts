import { NextRequest, NextResponse } from 'next/server';
import { requireTileAccess } from '@/shared/lib/auth/tile-access';
import { auth } from '@/auth';
import {
    createSwarmWorkspaceV2,
    getAgentRoles,
    getAgentSkills,
    getFlowTemplate,
} from '@/shared/lib/db/swarm-v2-client';
import { getSwarmWorkspaces } from '@/shared/lib/db/swarm-client';
import { runSwarmV3, initializeFlowState } from '@/features/swarm/lib/engine-v3';
import { resolveMissionTemplate } from '@/features/swarm/lib/mission-resolver';
import { getModelFor } from '@/shared/config/defaults';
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
            name: name_in,
            mission: mission_in,
            flow_graph: flow_graph_in,
            effort_level,
            max_spawnable_agents,
            max_iterations,
            execution_config,
            git_repo_path,
            model_id,
            template_id,
            flow_template_id,
            input_values: input_values_in,
        } = await req.json() as {
            name?: string;
            mission?: string;
            flow_graph?: FlowGraph;
            effort_level?: EffortLevel;
            max_spawnable_agents?: number;
            max_iterations?: number;
            execution_config?: ExecutionConfig;
            git_repo_path?: string;
            model_id?: string;
            template_id?: string;
            flow_template_id?: string;
            input_values?: Record<string, unknown>;
        };

        // M2b-1: payload from <InputForm> in the team-library drawer. Persisted
        // on the workspace so the engine (M2b-2 / M2c) can mission-template /
        // tool-param-inject the values.
        const inputValues: Record<string, unknown> =
            input_values_in && typeof input_values_in === 'object' ? input_values_in : {};

        let name: string | undefined = name_in;
        let mission: string | undefined = mission_in;
        let flow_graph: FlowGraph | undefined = flow_graph_in;
        let effortLevel: EffortLevel = effort_level ?? 'standard';
        let maxSpawnableAgents = max_spawnable_agents ?? 5;
        let maxIterations = max_iterations ?? 3;
        // Direct-Launch (TeamLibrary) sendet kein model_id — vorher hier 'default'
        // als string-literal das Foundry nicht kennt. Jetzt: getModelFor('agent') ist
        // der env-/code-default (gpt-5.4-1 auf Prod). tile-ai-config (resolveTileAiConfig)
        // wird im agent-executor sowieso nochmal drüber gelegt — Admin kann den Wert
        // dort dauerhaft überschreiben ohne dass dieser code-pfad ihn überschreibt.
        let modelId = model_id ?? getModelFor('agent');

        // ── V3/M2a: resolve template_id (accept both legacy field names) ──
        // Direct-launch from the TeamLibrary card sends only { template_id }.
        // Hydrate name / flow_graph / default settings from the template row
        // so the workspace can be created without a separate inputs form
        // (that comes in M2b).
        let resolvedTemplateId = template_id ?? flow_template_id ?? null;
        if (resolvedTemplateId) {
            const tpl = await getFlowTemplate(resolvedTemplateId);
            if (!tpl) {
                return NextResponse.json(
                    { error: `Template ${resolvedTemplateId} nicht gefunden.` },
                    { status: 404 },
                );
            }
            if (!name) name = tpl.name;

            // M2b-2: when the template carries a `mission_template`, resolve it
            // against the user-supplied `input_values` and let it override the
            // request-body mission ONLY when the body's mission is empty/whitespace.
            const missionTemplate =
                typeof tpl.default_settings?.mission_template === 'string'
                    ? tpl.default_settings.mission_template
                    : undefined;
            const bodyMissionEmpty =
                typeof mission !== 'string' || mission.trim().length === 0;
            if (
                missionTemplate &&
                Object.keys(inputValues).length > 0 &&
                bodyMissionEmpty
            ) {
                const resolved = resolveMissionTemplate(missionTemplate, inputValues).trim();
                if (resolved) mission = resolved;
            }

            if (!mission) mission = `Mission für ${tpl.name}`;
            if (!flow_graph?.nodes || flow_graph.nodes.length < 1) {
                // V2 / V3 FlowGraph share the runtime shape (Migration 032
                // adds `dynamic_pool`-nodes which V3 understands). The unified
                // type-file lives in M2d; for now cast through `unknown` to
                // bridge the two structurally-equal definitions.
                flow_graph = tpl.flow_graph as unknown as FlowGraph;
            }
            // Apply template's default settings only when the caller did
            // not pass an explicit override.
            const defaults = tpl.default_settings;
            if (defaults) {
                if (effort_level === undefined && defaults.effort_level) {
                    effortLevel = defaults.effort_level;
                }
                if (max_spawnable_agents === undefined && defaults.max_spawnable_agents) {
                    maxSpawnableAgents = defaults.max_spawnable_agents;
                }
                if (max_iterations === undefined && defaults.max_iterations) {
                    maxIterations = defaults.max_iterations;
                }
                if (model_id === undefined && defaults.model_id) {
                    modelId = defaults.model_id;
                }
            }
        }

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
        // V3: wenn kein flow_graph mitgeschickt wird (und auch kein Template
        // resolved hat), lade Free-Form-Template aus DB als letzten Fallback.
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

        // ── Final fallback: pin Free-Form template id if still unresolved ──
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
            inputValues,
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
            inputValues,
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
