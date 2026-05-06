// =============================================
// Agent Swarm V3 – Graph Execution Engine
// =============================================
// Core engine that walks a FlowGraph (directed graph with loop edges),
// replacing the hardcoded 5-phase pipeline from V1.
// =============================================

import pLimit from 'p-limit';
import {
    updateFlowState,
    addSwarmMessageV2,
    createSwarmAgentV2,
    updateSwarmGitInfo,
} from '@/shared/lib/db/swarm-v2-client';
import {
    updateSwarmStatus,
    getSwarmWorkspace,
    getSwarmAgents,
} from '@/shared/lib/db/swarm-client';
import { getUserByEmail } from '@/shared/lib/db/workspace-client';
import { insertNotification } from '@/shared/lib/db/notifications-client';
import {
    initSwarmBranch,
    tagIteration,
    tagFinal,
} from '@/shared/lib/git/swarm-git-service';
import type {
    SwarmExecutionContext,
    FlowGraph,
    FlowState,
    FlowNodeState,
    SwarmAgent,
    AgentSkill,
    AgentRole,
    FlowNode,
} from './types-v3';
import { getUserSkillsWithActiveVersion } from '@/shared/lib/db/swarm-v3-client';
import { runAgentNode } from './agent-executor';
import { captureLearnings } from './learning-capture';

// =============================================
// CONSTANTS
// =============================================

const CONCURRENCY_LIMIT = 3;
const LOOP_SLEEP_MS = 2_000;
const MAX_STALL_ITERATIONS = 100;
const MAX_RUNTIME_MS = 60 * 60 * 1000; // 60 minutes

// =============================================
// HELPERS
// =============================================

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

// =============================================
// FLOW STATE INITIALIZATION
// =============================================

/**
 * Creates the initial FlowState from a FlowGraph.
 * Nodes with no incoming edges (ignoring loop-back edges) start as 'ready'.
 * All others start as 'pending'.
 */
export function initializeFlowState(graph: FlowGraph): FlowState {
    // Collect node IDs that have at least one incoming non-loop edge
    const nodesWithIncoming = new Set<string>();
    for (const edge of graph.edges) {
        if (edge.target && edge.edge_type !== 'loop') {
            nodesWithIncoming.add(edge.target);
        }
    }

    const nodeStates: Record<string, FlowNodeState> = {};
    for (const node of graph.nodes) {
        const hasIncoming = nodesWithIncoming.has(node.id);
        nodeStates[node.id] = {
            node_id: node.id,
            status: hasIncoming ? 'pending' : 'ready',
            iteration: 0,
            result: null,
            agent_ids: [],
            started_at: null,
            completed_at: null,
        };
    }

    return {
        node_states: nodeStates,
        current_iteration: 0,
        started_at: new Date().toISOString(),
    };
}

// =============================================
// NODE QUERIES
// =============================================

/**
 * Returns IDs of all nodes currently in 'ready' status.
 */
export function findReadyNodes(graph: FlowGraph, state: FlowState): string[] {
    return graph.nodes
        .map(n => n.id)
        .filter(id => state.node_states[id]?.status === 'ready');
}

// =============================================
// EDGE PROCESSING / COMPLETION
// =============================================

/**
 * After a node completes, evaluate its outgoing edges and advance the graph.
 * Handles standard, conditional, loop, and terminal edge types.
 */
export async function processCompletedNode(
    ctx: SwarmExecutionContext,
    nodeId: string,
    result: unknown,
): Promise<void> {
    const { flowGraph, flowState, swarmId, maxIterations } = ctx;

    // Get all outgoing edges from this node
    const outgoingEdges = flowGraph.edges.filter(e => e.source === nodeId);

    for (const edge of outgoingEdges) {
        // Terminal edge — no target to advance
        if (!edge.target) continue;

        // Conditional edge — check if condition is met
        if (edge.condition) {
            if (!evaluateCondition(edge.condition, result)) continue;
        }

        // Loop edge — handle iteration logic
        if (edge.edge_type === 'loop') {
            flowState.current_iteration += 1;

            // Determine max iterations: node config takes priority, then ctx default
            const sourceNode = flowGraph.nodes.find(n => n.id === nodeId);
            const nodeMaxIterations = sourceNode?.config?.max_iterations ?? maxIterations;

            if (flowState.current_iteration < nodeMaxIterations) {
                // Under limit — reset downstream chain and loop back
                resetNodeChain(flowGraph, flowState, edge.target);
                await addSwarmMessageV2(swarmId, null, null, 'info',
                    `Loop iteration ${flowState.current_iteration}/${nodeMaxIterations} — resetting from node "${edge.target}"`
                );

                // Tag this iteration in git if configured
                if (ctx.gitRepoPath && ctx.gitBranch) {
                    try {
                        await tagIteration(
                            ctx.gitRepoPath,
                            ctx.gitBranch,
                            swarmId,
                            flowState.current_iteration,
                        );
                    } catch (err: any) {
                        console.warn(`[EngineV3] tagIteration failed:`, err?.message);
                    }
                }
            } else {
                // At or over limit — force-approve, do not loop
                await addSwarmMessageV2(swarmId, null, null, 'warn',
                    `Max iterations (${nodeMaxIterations}) reached on loop edge from "${nodeId}" to "${edge.target}". Force-approving.`
                );
                continue;
            }
        } else {
            // Standard / conditional edge — mark target as ready
            const targetState = flowState.node_states[edge.target];
            if (targetState) {
                targetState.status = 'ready';
            }
        }
    }
}

/**
 * Evaluates a simple condition against a node result.
 * Supports basic field-value matching.
 */
function evaluateCondition(
    condition: { type: string; field: string; value: unknown },
    result: unknown,
): boolean {
    if (!result || typeof result !== 'object') return false;
    const actual = (result as Record<string, unknown>)[condition.field];

    switch (condition.type) {
        case 'equals':
            return actual === condition.value;
        case 'not_equals':
            return actual !== condition.value;
        case 'contains':
            return typeof actual === 'string' && typeof condition.value === 'string'
                && actual.includes(condition.value);
        case 'truthy':
            return !!actual;
        case 'falsy':
            return !actual;
        default:
            // Unknown condition type — default to passing
            return true;
    }
}

// =============================================
// NODE CHAIN RESET (for loops)
// =============================================

/**
 * BFS from startNodeId following non-loop outgoing edges.
 * Resets all visited nodes to 'pending', increments their iteration counter.
 * Sets startNodeId itself to 'ready'.
 */
export function resetNodeChain(
    graph: FlowGraph,
    state: FlowState,
    startNodeId: string,
): void {
    const visited = new Set<string>();
    const queue = [startNodeId];

    while (queue.length > 0) {
        const current = queue.shift()!;
        if (visited.has(current)) continue;
        visited.add(current);

        const nodeState = state.node_states[current];
        if (nodeState) {
            nodeState.status = 'pending';
            nodeState.iteration += 1;
            nodeState.result = null;
            nodeState.started_at = null;
            nodeState.completed_at = null;
        }

        // Follow non-loop outgoing edges
        const outgoing = graph.edges.filter(
            e => e.source === current && e.target && e.edge_type !== 'loop'
        );
        for (const edge of outgoing) {
            if (edge.target && !visited.has(edge.target)) {
                queue.push(edge.target);
            }
        }
    }

    // The start node itself becomes ready (not just pending)
    const startState = state.node_states[startNodeId];
    if (startState) {
        startState.status = 'ready';
    }
}

// =============================================
// AGENT CREATION FROM FLOW (V3)
// =============================================

/**
 * Creates SwarmAgent records in the DB for each non-dynamic-pool node.
 * V3-only: sets ctx.leadAgentId for lead_coordinator nodes and persists
 * allowed_spawn_role_ids from node config to the DB row.
 */
export async function createAgentsFromFlowV3(
    ctx: SwarmExecutionContext,
): Promise<SwarmAgent[]> {
    const { flowGraph, flowState, swarmId, roles, effortLevel } = ctx;
    const agents: SwarmAgent[] = [];

    for (const node of flowGraph.nodes) {
        if (node.config?.dynamic_pool) continue;
        // Case-insensitive: Azure SQL UNIQUEIDENTIFIER returns uppercase, seed used lowercase.
        const targetRoleId = node.role_id.toLowerCase();
        const role = roles.find(r => r.id.toLowerCase() === targetRoleId);
        if (!role) {
            console.warn(`[EngineV3] Role "${node.role_id}" not found for node "${node.id}". Available role IDs: ${roles.map(r => r.id).join(', ')}`);
            continue;
        }

        // Use the existing V2 helper to create the agent row
        const sqlMod = await import('mssql');
        const { createSwarmAgentV2 } = await import('@/shared/lib/db/swarm-v2-client');
        const newAgent = await createSwarmAgentV2({
            swarmId,
            roleId: node.role_id,
            agentName: node.label || role.name,
            agentIndex: agents.length,
            skillIds: node.skill_ids ?? [],
            effortLevel: node.config?.effort_level ?? effortLevel,
            flowNodeId: node.id,
            isDynamic: false,
        });

        // V3-only: persist allowed_spawn_role_ids if specified on the node
        const allowedSpawn = node.config?.allowed_spawn_role_ids;
        if (allowedSpawn?.length) {
            const { getPool } = await import('@/shared/lib/db/sql-client');
            const pool = await getPool();
            await pool.request()
                .input('id', sqlMod.default.UniqueIdentifier, newAgent.id)
                .input('a', sqlMod.default.NVarChar, JSON.stringify(allowedSpawn))
                .query(`UPDATE SwarmAgents SET allowed_spawn_role_ids = @a WHERE id = @id`);
        }

        agents.push(newAgent as SwarmAgent);
        if (node.type === 'lead_coordinator') {
            ctx.leadAgentId = newAgent.id;
        }
        const ns = flowState.node_states[node.id];
        if (ns) ns.agent_ids.push(newAgent.id);
    }
    return agents;
}

// =============================================
// MAIN ORCHESTRATION (V3)
// =============================================

/**
 * Main V3 swarm orchestration function.
 * Runs as fire-and-forget from the API route.
 *
 * Walks the FlowGraph: finds READY nodes, executes them in parallel,
 * processes outgoing edges, handles loops/deadlocks, and finalizes
 * when all nodes are done.
 *
 * V3 additions:
 * - Loads skills with active-version snippet resolved via getUserSkillsWithActiveVersion
 * - Dynamically-spawned agents (is_dynamic=1, no flow_node_id) are injected
 *   as fake FlowNodes on each tick so the existing infrastructure handles them
 * - Sets ctx.leadAgentId when a lead_coordinator node is created
 */
export async function runSwarmV3(ctx: SwarmExecutionContext): Promise<void> {
    const startTime = Date.now();

    try {
        // ── Mark workspace as running ──────────────────
        await updateSwarmStatus(ctx.swarmId, 'running', { started_at: new Date() });
        await addSwarmMessageV2(ctx.swarmId, null, null, 'info',
            `Swarm V3 started. Mission: "${ctx.mission}"`
        );

        // ── Initialize git branch if repo path is configured ──
        if (ctx.gitRepoPath && !ctx.gitBranch) {
            try {
                const branch = await initSwarmBranch(
                    ctx.gitRepoPath,
                    ctx.swarmId,
                    ctx.mission.slice(0, 40) || 'swarm',
                );
                ctx.gitBranch = branch;
                await updateSwarmGitInfo(ctx.swarmId, ctx.gitRepoPath, branch);
                await addSwarmMessageV2(ctx.swarmId, null, null, 'info',
                    `Git branch initialized: ${branch}`,
                );
            } catch (err: any) {
                await addSwarmMessageV2(ctx.swarmId, null, null, 'warn',
                    `Git branch init failed: ${err?.message ?? err}. Continuing without git.`,
                );
                ctx.gitRepoPath = null;
                ctx.gitBranch = null;
            }
        }

        // ── Initialize flow state if empty ─────────────
        if (!ctx.flowState || Object.keys(ctx.flowState.node_states).length === 0) {
            ctx.flowState = initializeFlowState(ctx.flowGraph);
        }

        // V3: Load skills with active-version snippet resolved
        ctx.skills = await getUserSkillsWithActiveVersion(ctx.userId);

        // ── Create agents from flow nodes ──────────────
        if (ctx.agents.length === 0) {
            const agents = await createAgentsFromFlowV3(ctx);
            ctx.agents = agents;
        }

        // Persist initial flow state
        await updateFlowState(ctx.swarmId, ctx.flowState);

        // ── Main execution loop ────────────────────────
        const limit = pLimit(CONCURRENCY_LIMIT);
        let stallCounter = 0;

        while (true) {
            // Hard timeout check
            if (Date.now() - startTime > MAX_RUNTIME_MS) {
                throw new Error(`Swarm exceeded maximum runtime of 60 minutes`);
            }

            // Pause check
            if (await isSwarmPaused(ctx.swarmId)) {
                await addSwarmMessageV2(ctx.swarmId, null, null, 'info', 'Swarm paused — execution suspended.');
                return;
            }

            // Find nodes ready for execution
            const readyNodeIds = findReadyNodes(ctx.flowGraph, ctx.flowState);
            const runningNodeIds = Object.values(ctx.flowState.node_states)
                .filter(ns => ns.status === 'running')
                .map(ns => ns.node_id);

            // V3: dynamisch gespawnte Agents (is_dynamic=1) ohne flow_node_id mit-iterieren
            const dynamicReady = ctx.agents.filter(
                a => a.is_dynamic && a.status === 'idle' && !ctx.flowGraph.nodes.find(n => n.id === `dyn-${a.id}`),
            );
            for (const dynAgent of dynamicReady) {
                const dynRoleId = dynAgent.role_id.toLowerCase();
                const role = ctx.roles.find(r => r.id.toLowerCase() === dynRoleId);
                if (!role) continue;
                const fakeNode: FlowNode = {
                    id: `dyn-${dynAgent.id}`,
                    type: 'agent',
                    role_id: dynAgent.role_id,
                    skill_ids: dynAgent.skill_ids,
                    label: dynAgent.agent_name,
                    config: {
                        can_spawn_agents: !!role.permissions.can_spawn_agents,
                        allowed_spawn_role_ids: dynAgent.allowed_spawn_role_ids ?? [],
                        max_spawn_depth: 3,
                        max_spawn_per_node: 5,
                        scope_paths: dynAgent.scope_paths ?? undefined,
                        scope_label: dynAgent.scope_label ?? undefined,
                    },
                    position: { x: 0, y: 0 },
                };
                ctx.flowGraph.nodes.push(fakeNode);
                ctx.flowState.node_states[fakeNode.id] = {
                    node_id: fakeNode.id, status: 'ready', iteration: 0,
                    result: null, agent_ids: [dynAgent.id],
                    started_at: null, completed_at: null,
                };
            }

            // ── Completion check ───────────────────────
            const pendingNodes = Object.values(ctx.flowState.node_states)
                .filter(ns => ns.status !== 'completed' && ns.status !== 'failed');

            if (pendingNodes.length === 0 && readyNodeIds.length === 0 && runningNodeIds.length === 0) {
                // All nodes are done
                break;
            }

            // ── Deadlock detection ─────────────────────
            if (readyNodeIds.length === 0 && runningNodeIds.length === 0) {
                // No nodes ready and no nodes running — deadlock
                const stuckNodes = Object.values(ctx.flowState.node_states)
                    .filter(ns => ns.status === 'pending' || ns.status === 'blocked');

                if (stuckNodes.length > 0) {
                    await addSwarmMessageV2(ctx.swarmId, null, null, 'warn',
                        `Deadlock detected: ${stuckNodes.length} node(s) stuck. Force-completing.`
                    );
                    for (const stuck of stuckNodes) {
                        stuck.status = 'completed';
                        stuck.completed_at = new Date().toISOString();
                        stuck.result = { forced: true, reason: 'deadlock' };
                    }
                    await updateFlowState(ctx.swarmId, ctx.flowState);
                    continue;
                }
                // Nothing left to do
                break;
            }

            // ── Stall detection ────────────────────────
            if (readyNodeIds.length === 0) {
                // No ready nodes but some are running — wait
                stallCounter++;
                if (stallCounter >= MAX_STALL_ITERATIONS) {
                    await addSwarmMessageV2(ctx.swarmId, null, null, 'warn',
                        `Stall detected: no progress for ${MAX_STALL_ITERATIONS} iterations. Breaking.`
                    );
                    break;
                }
                await sleep(LOOP_SLEEP_MS);
                continue;
            }

            // Reset stall counter — we have work to do
            stallCounter = 0;

            // ── Execute ready nodes in parallel ────────
            const executionPromises = readyNodeIds.map(nodeId => limit(async () => {
                const node = ctx.flowGraph.nodes.find(n => n.id === nodeId);
                if (!node) return;

                // Mark node as running
                const nodeState = ctx.flowState.node_states[nodeId];
                if (nodeState) {
                    nodeState.status = 'running';
                    nodeState.started_at = new Date().toISOString();
                }
                await updateFlowState(ctx.swarmId, ctx.flowState);

                try {
                    // Get agents assigned to this node
                    const nodeAgents = ctx.agents.filter(a => a.flow_node_id === nodeId);

                    // Execute the node
                    const result = await runAgentNode(ctx, node, nodeAgents);

                    // Mark node as completed
                    if (nodeState) {
                        nodeState.status = 'completed';
                        nodeState.completed_at = new Date().toISOString();
                        nodeState.result = result;
                    }

                    // Process outgoing edges
                    await processCompletedNode(ctx, nodeId, result);

                } catch (error: any) {
                    console.error(`[EngineV3] Node "${nodeId}" failed:`, error);

                    if (nodeState) {
                        nodeState.status = 'failed';
                        nodeState.completed_at = new Date().toISOString();
                        nodeState.result = { error: error?.message ?? 'Unknown error' };
                    }

                    await addSwarmMessageV2(ctx.swarmId, null, null, 'err',
                        `Node "${node.label || nodeId}" failed: ${error?.message}`
                    );
                }
            }));

            await Promise.all(executionPromises);

            // Persist state after batch
            await updateFlowState(ctx.swarmId, ctx.flowState);

            // Small delay to avoid tight spinning
            await sleep(LOOP_SLEEP_MS);
        }

        // ── Completion ─────────────────────────────────
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        // Tag final state in git if configured
        if (ctx.gitRepoPath && ctx.gitBranch) {
            try {
                await tagFinal(ctx.gitRepoPath, ctx.gitBranch, ctx.swarmId);
            } catch (err: any) {
                console.warn(`[EngineV3] tagFinal failed:`, err?.message);
            }
        }

        const finalSummary = await buildResultSummaryV3(ctx);
        await updateSwarmStatus(ctx.swarmId, 'completed', {
            result_summary: finalSummary,
            finished_at: new Date(),
        });
        await addSwarmMessageV2(ctx.swarmId, null, null, 'done',
            `Swarm V3 completed in ${formatRuntime(runtimeSeconds)}. All nodes finished.`
        );

        // V3: Bell-Notification an den User
        await notifySwarmDone(ctx, 'completed', finalSummary).catch(err => {
            console.warn('[EngineV3] notifySwarmDone failed:', err?.message);
        });

        // M4-1: Skill-Learning-Hook (fire-and-forget). MUST NOT block the
        // run-completion path — Foundry timeouts here are silent. Wrap in
        // .catch so an unhandled rejection from the inner Foundry call
        // never propagates up and crashes the engine process.
        captureLearnings(ctx).catch(err => {
            console.warn('[EngineV3] captureLearnings background hook failed:', err?.message ?? err);
        });

    } catch (error: any) {
        console.error(`[EngineV3] Swarm ${ctx.swarmId} fatal error:`, error);

        const failSummary = `Error: ${error?.message}`;
        await updateSwarmStatus(ctx.swarmId, 'failed', {
            result_summary: failSummary,
            finished_at: new Date(),
        });
        await addSwarmMessageV2(ctx.swarmId, null, null, 'err',
            `Swarm V3 failed: ${error?.message}`
        );

        await notifySwarmDone(ctx, 'failed', failSummary).catch(err => {
            console.warn('[EngineV3] notifySwarmDone failed:', err?.message);
        });
    }
}

/**
 * V3 result-summary: enthält das Lead-Coord-Output (oder, falls kein Lead,
 * eine Liste aller Agent-Outputs). Wird im Dashboard prominent als „Result"
 * gerendert wenn der Run fertig ist.
 */
async function buildResultSummaryV3(ctx: SwarmExecutionContext): Promise<string> {
    const agents = await getSwarmAgents(ctx.swarmId);
    if (agents.length === 0) return 'Swarm completed without agents.';

    // V1 SwarmAgent type doesn't expose spawned_by_agent_id (V2+ field, present in DB row).
    const lead = ctx.leadAgentId
        ? agents.find(a => a.id === ctx.leadAgentId)
        : agents.find(a => (a as unknown as { spawned_by_agent_id: string | null }).spawned_by_agent_id == null);

    if (lead?.last_output) {
        const others = agents
            .filter(a => a.id !== lead.id && a.last_output)
            .map(a => `- **${a.agent_name}**: ${(a.last_output ?? '').slice(0, 200).replace(/\s+/g, ' ').trim()}…`);
        const tail = others.length ? `\n\n---\n_Sub-Agents (${others.length}):_\n${others.join('\n')}` : '';
        return `${lead.last_output}${tail}`;
    }

    // Fallback: concatenate everything
    return agents
        .map(a => `## ${a.agent_name}\n${a.last_output ?? '(no output)'}`)
        .join('\n\n---\n\n');
}

/**
 * V3 bell-notification: insert per Notification an die globale UI.
 * Source = 'swarm', SourceId = swarmId, LinkUrl öffnet das Dashboard.
 */
async function notifySwarmDone(
    ctx: SwarmExecutionContext,
    status: 'completed' | 'failed',
    body: string,
): Promise<void> {
    const me = await getUserByEmail(ctx.userId);
    if (!me?.id) return;

    const workspace = await getSwarmWorkspace(ctx.swarmId);
    const name = workspace?.name ?? 'Swarm';
    const title = status === 'completed'
        ? `Swarm "${name}" fertig`
        : `Swarm "${name}" fehlgeschlagen`;

    await insertNotification({
        userId: me.id,
        source: 'swarm',
        sourceId: ctx.swarmId,
        title,
        body: body.slice(0, 900),
        linkUrl: `/de/swarm?id=${ctx.swarmId}`,
    });
}

// =============================================
// RESULT SUMMARY
// =============================================

/**
 * Builds a short summary string from the final flow state.
 */
function buildResultSummary(state: FlowState): string {
    const nodeStates = Object.values(state.node_states);
    const completed = nodeStates.filter(ns => ns.status === 'completed').length;
    const failed = nodeStates.filter(ns => ns.status === 'failed').length;
    const total = nodeStates.length;

    let summary = `${completed}/${total} nodes completed`;
    if (failed > 0) summary += `, ${failed} failed`;
    if (state.current_iteration > 0) summary += `, ${state.current_iteration} loop iteration(s)`;
    return summary;
}
