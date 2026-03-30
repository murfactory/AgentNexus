import pLimit from 'p-limit';
import {
    getSwarmAgents,
    getSwarmTasks,
    updateSwarmStatus,
    updateSwarmAgent,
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

        // Check if paused
        if (await isSwarmPaused(ctx.swarmId)) return;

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

        // Check if paused
        if (await isSwarmPaused(ctx.swarmId)) return;

        // ── Phase 3: Build ──────────────────────────────
        const builders = ctx.agents.filter(a => a.role === 'builder');
        if (builders.length === 0) {
            throw new Error('No builder agents found in swarm');
        }

        await addSwarmMessage(ctx.swarmId, null, null, 'info',
            `Phase 3: Building (${builders.length} builder(s), ${tasks.length} task(s))`
        );

        await runBuildPhase(ctx, builders, tasks);

        // Check if paused
        if (await isSwarmPaused(ctx.swarmId)) return;

        // ── Phase 4: Review ─────────────────────────────
        const reviewers = ctx.agents.filter(a => a.role === 'reviewer');
        if (reviewers.length > 0) {
            await addSwarmMessage(ctx.swarmId, null, null, 'info',
                `Phase 4: Review (${reviewers.length} reviewer(s))`
            );

            await runReviewPhase(ctx, builders, reviewers);
        } else {
            // No reviewers – mark all in_review tasks as complete
            const currentTasks = await getSwarmTasks(ctx.swarmId);
            for (const task of currentTasks.filter(t => t.status === 'in_review')) {
                const { updateSwarmTask } = await import('@/shared/lib/db/swarm-client');
                await updateSwarmTask(task.id, { status: 'complete' });
            }
        }

        // Check if paused
        if (await isSwarmPaused(ctx.swarmId)) return;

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
 * Build phase: assigns tasks to builders and runs them in parallel.
 * Respects task dependencies – tasks with unmet deps wait.
 */
async function runBuildPhase(
    ctx: SwarmExecutionContext,
    builders: SwarmAgent[],
    tasks: SwarmTask[]
): Promise<void> {
    const limit = pLimit(Math.min(builders.length, 3));
    let builderQueue = [...builders];
    let remainingTasks = [...tasks];
    let retryCount = 0;
    const maxRetries = remainingTasks.length * MAX_REVIEW_RETRIES;

    while (remainingTasks.length > 0 && retryCount < maxRetries) {
        // Check for pause
        if (await isSwarmPaused(ctx.swarmId)) return;

        // Get current task states from DB
        const currentTasks = await getSwarmTasks(ctx.swarmId);
        const completedTaskIds = new Set(
            currentTasks.filter(t => t.status === 'complete' || t.status === 'in_review')
                .map(t => t.id)
        );

        // Find tasks ready to build (todo status, all deps met)
        const readyTasks = currentTasks.filter(t =>
            t.status === 'todo' &&
            t.dependencies.every(depId => completedTaskIds.has(depId))
        );

        if (readyTasks.length === 0) {
            // Check if anything is still in_progress
            const inProgress = currentTasks.filter(t => t.status === 'in_progress');
            if (inProgress.length === 0) {
                // Nothing left to do
                break;
            }
            // Wait for in-progress tasks to finish
            await sleep(2000);
            retryCount++;
            continue;
        }

        // Assign ready tasks to available builders
        const assignments: Promise<void>[] = [];
        for (const task of readyTasks) {
            const builder = builderQueue.shift();
            if (!builder) {
                // All builders busy – wait and retry
                break;
            }

            assignments.push(
                limit(async () => {
                    try {
                        await runBuilderAgent(ctx, builder, task);
                    } finally {
                        // Return builder to queue
                        builderQueue.push(builder);
                    }
                })
            );
        }

        if (assignments.length > 0) {
            await Promise.all(assignments);
        } else {
            await sleep(1000);
            retryCount++;
        }

        // Refresh remaining tasks
        const updatedTasks = await getSwarmTasks(ctx.swarmId);
        remainingTasks = updatedTasks.filter(t => t.status === 'todo' || t.status === 'in_progress');
    }
}

/**
 * Review phase: reviewer checks each completed task.
 * If changes are requested, task goes back to a builder.
 */
async function runReviewPhase(
    ctx: SwarmExecutionContext,
    builders: SwarmAgent[],
    reviewers: SwarmAgent[]
): Promise<void> {
    const limit = pLimit(Math.min(reviewers.length, 2));
    let reviewRound = 0;

    while (reviewRound < MAX_REVIEW_RETRIES + 1) {
        // Check for pause
        if (await isSwarmPaused(ctx.swarmId)) return;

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
            await runBuildPhase(ctx, builders, todoTasks);
        }

        reviewRound++;
    }

    // Force-complete any remaining in_review tasks
    const finalTasks = await getSwarmTasks(ctx.swarmId);
    const { updateSwarmTask } = await import('@/shared/lib/db/swarm-client');
    for (const task of finalTasks.filter(t => t.status === 'in_review')) {
        await updateSwarmTask(task.id, { status: 'complete' });
    }
}

/**
 * Check if swarm has been paused by the user.
 */
async function isSwarmPaused(swarmId: string): Promise<boolean> {
    const { getSwarmWorkspace } = await import('@/shared/lib/db/swarm-client');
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
