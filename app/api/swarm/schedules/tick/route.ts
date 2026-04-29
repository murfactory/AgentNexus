import { NextRequest, NextResponse } from 'next/server';
import {
    getDueSchedules,
    hasActiveRunForSchedule,
    markScheduleRun,
    getFlowTemplate,
    getAgentRoles,
    getAgentSkills,
    createSwarmWorkspaceV2,
} from '@/shared/lib/db/swarm-v2-client';
import { runSwarmV3, initializeFlowState } from '@/features/swarm/lib/engine-v3';
import { resolveMissionTemplate } from '@/features/swarm/lib/mission-resolver';
import { computeNextRun } from '@/features/swarm/lib/cron';
import type {
    FlowGraph,
    EffortLevel,
    ExecutionConfig,
    SwarmExecutionContext,
} from '@/features/swarm/lib/types-v3';

export const runtime = 'nodejs';

/**
 * POST /api/swarm/schedules/tick — invoked by GitHub-Actions cron every 5 min.
 *
 * Auth: `x-cron-secret` header MUST equal `process.env.SWARM_CRON_SECRET`.
 * No NextAuth cookie required.
 */
export async function POST(req: NextRequest) {
    const secret = process.env.SWARM_CRON_SECRET;
    const provided = req.headers.get('x-cron-secret');

    // Length check + literal === — small surface; we accept the timing leak
    // because the secret is generated server-side and not user-derived.
    if (!secret || !provided || provided.length !== secret.length || provided !== secret) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const now = new Date();
    let processed = 0;
    let skipped = 0;
    const scheduledIds: string[] = [];
    const errors: { id: string; error: string }[] = [];

    try {
        const due = await getDueSchedules(now);

        for (const schedule of due) {
            try {
                // ── Concurrency guard ─────────────────────────
                const active = await hasActiveRunForSchedule(schedule.id);
                if (active) {
                    skipped += 1;
                    console.log(`[Schedule ${schedule.id}] skipped — previous run still active`);
                    // Still advance next_run_at so we don't keep scanning the same row;
                    // last_run_at stays untouched because no new run was kicked off.
                    const nextRunAt = computeNextRun(schedule.cron_expression, now);
                    await markScheduleRun(schedule.id, schedule.last_run_at ? new Date(schedule.last_run_at) : now, nextRunAt);
                    continue;
                }

                // ── Resolve template ──────────────────────────
                const tpl = await getFlowTemplate(schedule.template_id);
                if (!tpl) {
                    errors.push({ id: schedule.id, error: `Template ${schedule.template_id} nicht gefunden.` });
                    // Advance next_run_at anyway to avoid a tight loop.
                    const nextRunAt = computeNextRun(schedule.cron_expression, now);
                    await markScheduleRun(schedule.id, now, nextRunAt);
                    continue;
                }

                // ── Resolve mission with extras (last_run_at) ─
                const inputValues = (schedule.input_values ?? {}) as Record<string, unknown>;
                const missionTemplateRaw = (tpl.default_settings as { mission_template?: unknown } | undefined)?.mission_template;
                const missionTemplate = typeof missionTemplateRaw === 'string' ? missionTemplateRaw : null;

                let mission: string;
                if (missionTemplate) {
                    const resolved = resolveMissionTemplate(
                        missionTemplate,
                        inputValues,
                        now,
                        { last_run_at: schedule.last_run_at ?? '' },
                    ).trim();
                    mission = resolved.length > 0 ? resolved : `Mission für ${tpl.name}`;
                } else {
                    mission = `Mission für ${tpl.name}`;
                }

                // ── Compute next_run_at + persist BEFORE firing ──
                const nextRunAt = computeNextRun(schedule.cron_expression, now);
                await markScheduleRun(schedule.id, now, nextRunAt);

                // ── Pick effort/limits/model from template defaults ──
                const defaults = tpl.default_settings;
                const effortLevel: EffortLevel = (defaults?.effort_level as EffortLevel) ?? 'standard';
                const maxSpawnableAgents = defaults?.max_spawnable_agents ?? 5;
                const maxIterations = defaults?.max_iterations ?? 3;
                const modelId = defaults?.model_id ?? 'default';

                const flowGraph = tpl.flow_graph as unknown as FlowGraph;
                if (!flowGraph?.nodes || flowGraph.nodes.length < 1) {
                    errors.push({ id: schedule.id, error: 'Template hat keinen flow_graph.' });
                    continue;
                }

                // ── Create workspace ──────────────────────────
                const workspace = await createSwarmWorkspaceV2({
                    userId: schedule.user_id,
                    name: `${tpl.name} (${now.toISOString().slice(0, 10)})`,
                    mission,
                    flowGraph,
                    flowTemplateId: schedule.template_id,
                    effortLevel,
                    maxSpawnableAgents,
                    maxIterations,
                    modelId,
                    inputValues,
                    scheduleId: schedule.id,
                });

                // ── Build execution context ───────────────────
                const [roles, skills] = await Promise.all([
                    getAgentRoles(schedule.user_id),
                    getAgentSkills(schedule.user_id),
                ]);

                const flowState = initializeFlowState(flowGraph);
                const executionConfig: ExecutionConfig = {
                    vcpu: 1,
                    memory_gb: 2,
                    timeout_seconds: 3600,
                };

                const ctx: SwarmExecutionContext = {
                    swarmId: workspace.id,
                    userId: schedule.user_id,
                    mission,
                    flowGraph,
                    flowState,
                    inputValues,
                    effortLevel,
                    maxSpawnableAgents,
                    maxIterations,
                    executionConfig,
                    modelId,
                    gitRepoPath: null,
                    gitBranch: null,
                    agents: [],
                    roles,
                    skills,
                    leadAgentId: null,
                };

                // Fire-and-forget: do not await runSwarmV3 — that would block
                // the tick handler for the entire run.
                runSwarmV3(ctx).catch(err => {
                    console.error(
                        `[Schedule ${schedule.id} → Swarm ${workspace.id}] Background execution failed:`,
                        err instanceof Error ? err.message : err,
                    );
                });

                processed += 1;
                scheduledIds.push(workspace.id);
            } catch (innerErr: unknown) {
                const message = innerErr instanceof Error ? innerErr.message : 'Unknown error';
                console.error(`[Schedule ${schedule.id}] tick failure:`, message);
                errors.push({ id: schedule.id, error: message });
            }
        }

        return NextResponse.json({
            processed,
            skipped,
            scheduledIds,
            errors: errors.length > 0 ? errors : undefined,
        });
    } catch (error: unknown) {
        const message = error instanceof Error ? error.message : 'Unknown error';
        console.error('Tick handler failed:', message);
        return NextResponse.json(
            { error: 'Tick fehlgeschlagen.', details: message },
            { status: 500 },
        );
    }
}
