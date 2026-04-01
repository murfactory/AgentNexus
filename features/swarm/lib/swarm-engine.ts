import pLimit from 'p-limit';
import {
    getSwarmAgents,
    getSwarmTasks,
    getSwarmWorkspace,
    updateSwarmStatus,
    updateSwarmAgent,
    updateSwarmTask,
    addSwarmMessage,
} from '@/shared/lib/db/swarm-client';
import type {
    SwarmExecutionContext,
    SwarmAgent,
    SwarmTask,
    SwarmSettings,
    TeamConfig,
} from './types';
import { runScoutAgent } from './scout-agent';
import { runCoordinatorDecomposition, runCoordinatorSynthesis } from './coordinator-agent';
import { runBuilderAgent } from './builder-agent';
import { runReviewerAgent } from './reviewer-agent';

const MAX_REVIEW_RETRIES = 2;
const DEFAULT_MAX_RUNTIME_MINUTES = 60;

/**
 * Main swarm orchestration engine.
 * Runs as fire-and-forget from the API route.
 *
 * 5-Phase Pipeline:
 * 1. Scout Phase – map codebase
 * 2. Decomposition – coordinator creates tasks
 * 3. Build Phase – builders work in parallel
 * 4. Review Phase – reviewer checks each task
 * 5. Synthesis – coordinator summarizes results
 */
export async function runSwarm(ctx: SwarmExecutionContext): Promise<void> {
    const startTime = Date.now();
    const maxRuntimeMs = (ctx.settings.maxRuntimeMinutes || DEFAULT_MAX_RUNTIME_MINUTES) * 60 * 1000;

    const checkTimeout = () => {
        if (Date.now() - startTime > maxRuntimeMs) {
            throw new Error(`Swarm exceeded maximum runtime of ${ctx.settings.maxRuntimeMinutes || DEFAULT_MAX_RUNTIME_MINUTES} minutes`);
        }
    };

    try {
        // Mark swarm as running
        await updateSwarmStatus(ctx.swarmId, 'running', { started_at: new Date() });
        await addSwarmMessage(ctx.swarmId, null, null, 'info',
            `Swarm started. Mission: "${ctx.mission}"`
        );

        // ── Phase 1: Scout ──────────────────────────────
        const scouts = ctx.agents.filter(a => a.role === 'scout');
        let scoutIntelligence = '';

        if (scouts.length > 0) {
            await addSwarmMessage(ctx.swarmId, null, null, 'info',
                `Phase 1: Scout reconnaissance (${scouts.length} scout(s))`
            );

            // Run scouts in parallel
            const limit = pLimit(3);
            const scoutResults = await Promise.all(
                scouts.map(scout => limit(() => runScoutAgent(ctx, scout)))
            );
            scoutIntelligence = scoutResults.filter(Boolean).join('\n\n---\n\n');
        }

        // Check if paused or timed out
        if (await isSwarmPaused(ctx.swarmId)) return;
        checkTimeout();

        // ── Phase 2: Coordinator Decomposition ──────────
        const coordinators = ctx.agents.filter(a => a.role === 'coordinator');
        if (coordinators.length === 0) {
            throw new Error('No coordinator agent found in swarm');
        }

        await addSwarmMessage(ctx.swarmId, null, null, 'info',
            'Phase 2: Coordinator decomposing mission into tasks'
        );

        const coordinator = coordinators[0];
        const tasks = await runCoordinatorDecomposition(ctx, coordinator, scoutIntelligence || undefined);

        if (tasks.length === 0) {
            throw new Error('Coordinator produced no tasks');
        }

        await addSwarmMessage(ctx.swarmId, null, null, 'info',
            `Decomposition complete: ${tasks.length} task(s) created`
        );

        // Check if paused or timed out
        if (await isSwarmPaused(ctx.swarmId)) return;
        checkTimeout();

        // ── Phase 3: Build ──────────────────────────────
        const builders = ctx.agents.filter(a => a.role === 'builder');
        if (builders.length === 0) {
            throw new Error('No builder agents found in swarm');
        }

        await addSwarmMessage(ctx.swarmId, null, null, 'info',
            `Phase 3: Building (${builders.length} builder(s), ${tasks.length} task(s))`
        );

        await runBuildPhase(ctx, builders, tasks, checkTimeout);

        // Check if paused or timed out
        if (await isSwarmPaused(ctx.swarmId)) return;
        checkTimeout();

        // ── Phase 4: Review ─────────────────────────────
        const reviewers = ctx.agents.filter(a => a.role === 'reviewer');
        if (reviewers.length > 0) {
            await addSwarmMessage(ctx.swarmId, null, null, 'info',
                `Phase 4: Review (${reviewers.length} reviewer(s))`
            );

            await runReviewPhase(ctx, builders, reviewers, checkTimeout);
        } else {
            // No reviewers – mark all in_review tasks as complete
            const currentTasks = await getSwarmTasks(ctx.swarmId);
            for (const task of currentTasks.filter(t => t.status === 'in_review')) {
                await updateSwarmTask(task.id, { status: 'complete' });
            }
        }

        // Check if paused or timed out
        if (await isSwarmPaused(ctx.swarmId)) return;
        checkTimeout();

        // ── Phase 5: Synthesis ──────────────────────────
        await addSwarmMessage(ctx.swarmId, null, null, 'info',
            'Phase 5: Coordinator synthesizing results'
        );

        const summary = await runCoordinatorSynthesis(ctx, coordinator);

        // ── Complete ────────────────────────────────────
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);
        await updateSwarmStatus(ctx.swarmId, 'completed', { result_summary: summary, finished_at: new Date() });
        await addSwarmMessage(ctx.swarmId, null, null, 'done',
            `Swarm completed in ${formatRuntime(runtimeSeconds)}. All phases finished.`
        );

    } catch (error: any) {
        console.error(`[Swarm ${ctx.swarmId}] Fatal error:`, error);

        await updateSwarmStatus(ctx.swarmId, 'failed', { result_summary: `Error: ${error?.message}`, finished_at: new Date() });
        await addSwarmMessage(ctx.swarmId, null, null, 'err',
            `Swarm failed: ${error?.message}`
        );
    }
}

/**
 * Resume a paused swarm from where it left off.
 * Determines the current phase based on task/agent states
 * and continues execution.
 */
export async function resumeSwarm(swarmId: string): Promise<void> {
    const workspace = await getSwarmWorkspace(swarmId);
    if (!workspace) return;

    const agents = await getSwarmAgents(swarmId);
    const tasks = await getSwarmTasks(swarmId);

    const ctx: SwarmExecutionContext = {
        swarmId,
        userId: workspace.user_id,
        mission: workspace.mission,
        teamConfig: workspace.team_config,
        settings: workspace.settings,
        agents,
    };

    const startTime = workspace.started_at ? new Date(workspace.started_at).getTime() : Date.now();
    const maxRuntimeMs = (workspace.settings.maxRuntimeMinutes || DEFAULT_MAX_RUNTIME_MINUTES) * 60 * 1000;

    const checkTimeout = () => {
        if (Date.now() - startTime > maxRuntimeMs) {
            throw new Error(`Swarm exceeded maximum runtime of ${workspace.settings.maxRuntimeMinutes || DEFAULT_MAX_RUNTIME_MINUTES} minutes`);
        }
    };

    try {
        await addSwarmMessage(swarmId, null, null, 'info', 'Swarm resumed');

        // Determine current phase based on state
        const hasTasks = tasks.length > 0;
        const hasIncompleteTasks = tasks.some(t => t.status === 'todo' || t.status === 'in_progress');
        const hasReviewTasks = tasks.some(t => t.status === 'in_review');
        const allComplete = hasTasks && tasks.every(t => t.status === 'complete' || t.status === 'cancelled');

        const builders = agents.filter(a => a.role === 'builder');
        const reviewers = agents.filter(a => a.role === 'reviewer');
        const coordinator = agents.find(a => a.role === 'coordinator');

        if (!hasTasks) {
            // No tasks yet – need to run from the beginning
            await runSwarm(ctx);
            return;
        }

        // Resume from the appropriate phase
        if (hasIncompleteTasks) {
            // Phase 3: Continue building
            await addSwarmMessage(swarmId, null, null, 'info',
                `Resuming Phase 3: Building (${tasks.filter(t => t.status === 'todo').length} tasks remaining)`
            );
            await runBuildPhase(ctx, builders, tasks.filter(t => t.status === 'todo'), checkTimeout);

            if (await isSwarmPaused(swarmId)) return;
            checkTimeout();
        }

        if (hasReviewTasks || tasks.some(t => t.status === 'in_review')) {
            // Phase 4: Review
            if (reviewers.length > 0) {
                await addSwarmMessage(swarmId, null, null, 'info', 'Resuming Phase 4: Review');
                await runReviewPhase(ctx, builders, reviewers, checkTimeout);
            } else {
                const currentTasks = await getSwarmTasks(swarmId);
                for (const task of currentTasks.filter(t => t.status === 'in_review')) {
                    await updateSwarmTask(task.id, { status: 'complete' });
                }
            }

            if (await isSwarmPaused(swarmId)) return;
            checkTimeout();
        }

        // Phase 5: Synthesis
        if (coordinator) {
            await addSwarmMessage(swarmId, null, null, 'info', 'Resuming Phase 5: Synthesis');
            const summary = await runCoordinatorSynthesis(ctx, coordinator);

            const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);
            await updateSwarmStatus(swarmId, 'completed', { result_summary: summary, finished_at: new Date() });
            await addSwarmMessage(swarmId, null, null, 'done',
                `Swarm completed in ${formatRuntime(runtimeSeconds)}. All phases finished.`
            );
        }

    } catch (error: any) {
        console.error(`[Swarm ${swarmId}] Resume error:`, error);
        await updateSwarmStatus(swarmId, 'failed', { result_summary: `Error: ${error?.message}`, finished_at: new Date() });
        await addSwarmMessage(swarmId, null, null, 'err', `Swarm failed: ${error?.message}`);
    }
}

/**
 * Build phase: assigns tasks to builders and runs them in parallel.
 * Respects task dependencies – tasks with unmet deps wait.
 * Uses a Set to track busy builders (no race conditions).
 */
async function runBuildPhase(
    ctx: SwarmExecutionContext,
    builders: SwarmAgent[],
    _initialTasks: SwarmTask[],
    checkTimeout: () => void
): Promise<void> {
    const concurrency = Math.min(builders.length, 3);
    const limit = pLimit(concurrency);
    const busyBuilders = new Set<string>();
    let stallCount = 0;
    const maxStalls = 50; // ~100 seconds of stalling before giving up

    while (stallCount < maxStalls) {
        // Check for pause and timeout
        if (await isSwarmPaused(ctx.swarmId)) return;
        checkTimeout();

        // Get current task states from DB
        const currentTasks = await getSwarmTasks(ctx.swarmId);
        const completedTaskIds = new Set(
            currentTasks.filter(t => t.status === 'complete' || t.status === 'in_review')
                .map(t => t.id)
        );

        // Check if all tasks are done
        const remainingTasks = currentTasks.filter(t => t.status === 'todo' || t.status === 'in_progress');
        if (remainingTasks.length === 0) break;

        // Find tasks ready to build (todo status, all deps met)
        const readyTasks = currentTasks.filter(t =>
            t.status === 'todo' &&
            t.dependencies.every(depId => completedTaskIds.has(depId))
        );

        // Find available builders (not currently busy)
        const availableBuilders = builders.filter(b => !busyBuilders.has(b.id));

        if (readyTasks.length === 0 || availableBuilders.length === 0) {
            // Check if anything is still in_progress
            const inProgress = currentTasks.filter(t => t.status === 'in_progress');
            if (inProgress.length === 0 && readyTasks.length === 0) {
                // Nothing in progress and nothing ready – check for deadlocked deps
                const todoTasks = currentTasks.filter(t => t.status === 'todo');
                if (todoTasks.length > 0) {
                    await addSwarmMessage(ctx.swarmId, null, null, 'warn',
                        `${todoTasks.length} task(s) have unresolvable dependencies. Force-starting them.`
                    );
                    // Clear dependencies to unblock
                    for (const task of todoTasks) {
                        await updateSwarmTask(task.id, { dependencies: [] });
                    }
                } else {
                    break;
                }
            }
            // Wait for in-progress tasks to finish
            await sleep(2000);
            stallCount++;
            continue;
        }

        stallCount = 0; // Reset stall counter when we make progress

        // Assign ready tasks to available builders
        const assignments: Promise<void>[] = [];
        const tasksToAssign = readyTasks.slice(0, availableBuilders.length);

        for (let i = 0; i < tasksToAssign.length; i++) {
            const task = tasksToAssign[i];
            const builder = availableBuilders[i];
            busyBuilders.add(builder.id);

            assignments.push(
                limit(async () => {
                    try {
                        await runBuilderAgent(ctx, builder, task);
                    } finally {
                        busyBuilders.delete(builder.id);
                    }
                })
            );
        }

        await Promise.all(assignments);
    }
}

/**
 * Review phase: reviewer checks each completed task.
 * If changes are requested, task goes back to a builder.
 */
async function runReviewPhase(
    ctx: SwarmExecutionContext,
    builders: SwarmAgent[],
    reviewers: SwarmAgent[],
    checkTimeout: () => void
): Promise<void> {
    const limit = pLimit(Math.min(reviewers.length, 2));
    let reviewRound = 0;

    while (reviewRound < MAX_REVIEW_RETRIES + 1) {
        // Check for pause and timeout
        if (await isSwarmPaused(ctx.swarmId)) return;
        checkTimeout();

        const tasks = await getSwarmTasks(ctx.swarmId);
        const tasksToReview = tasks.filter(t => t.status === 'in_review');

        if (tasksToReview.length === 0) break;

        // Review tasks in parallel
        const reviewResults = await Promise.all(
            tasksToReview.map((task, i) => {
                const reviewer = reviewers[i % reviewers.length];
                return limit(() => runReviewerAgent(ctx, reviewer, task));
            })
        );

        // Check if any tasks were sent back for changes
        const rejected = reviewResults.filter(r => !r.approved);
        if (rejected.length === 0) break;

        // Re-build rejected tasks
        await addSwarmMessage(ctx.swarmId, null, null, 'warn',
            `${rejected.length} task(s) need changes. Re-running builders (round ${reviewRound + 1}/${MAX_REVIEW_RETRIES})`
        );

        const rejectedTasks = await getSwarmTasks(ctx.swarmId);
        const todoTasks = rejectedTasks.filter(t => t.status === 'todo');

        if (todoTasks.length > 0 && reviewRound < MAX_REVIEW_RETRIES) {
            await runBuildPhase(ctx, builders, todoTasks, checkTimeout);
        }

        reviewRound++;
    }

    // Force-complete any remaining in_review tasks
    const finalTasks = await getSwarmTasks(ctx.swarmId);
    for (const task of finalTasks.filter(t => t.status === 'in_review')) {
        await updateSwarmTask(task.id, { status: 'complete' });
    }
}

/**
 * Check if swarm has been paused by the user.
 */
async function isSwarmPaused(swarmId: string): Promise<boolean> {
    const workspace = await getSwarmWorkspace(swarmId);
    return workspace?.status === 'paused';
}

function sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function formatRuntime(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m}m ${s}s`;
}
