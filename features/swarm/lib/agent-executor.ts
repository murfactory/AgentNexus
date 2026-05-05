// =============================================
// Agent Swarm V3 – Agent Executor
// =============================================
// Handles actual execution of agent nodes in the flow graph.
// Called by the graph engine for each node via runAgentNode().
// =============================================

import { generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import { resolveTileAiConfig } from '@/shared/lib/ai/tile-ai-config';
import { TileAiDisabledError } from '@/shared/lib/ai/errors';
import { updateSwarmAgent } from '@/shared/lib/db/swarm-client';
import {
    addSwarmMessageV2,
    getAgentRole,
    getAgentSkill,
    getSubscribedChannelMessages,
} from '@/shared/lib/db/swarm-v2-client';
import { getOperatorMessagesForAgent } from '@/shared/lib/db/swarm-v3-client';
import { addLlmCost } from '@/shared/lib/db/swarm-v3-client';
import { buildToolsForAgent } from './tool-registry';
import type {
    SwarmExecutionContext,
    FlowNode,
    SwarmAgent,
    AgentRole,
    AgentSkill,
    EffortLevel,
} from './types-v3';

// =============================================
// CONSTANTS
// =============================================

/** Max LLM tool-loop steps per effort level */
const EFFORT_MAX_STEPS: Record<EffortLevel, number> = {
    quick: 5,
    standard: 15,
    thorough: 25,
    max: 50,
};

// =============================================
// PUBLIC API
// =============================================

/**
 * Execute an agent node in the flow graph.
 *
 * If the node has a single agent, runs it directly.
 * If the node has multiple agents (dynamic pool), runs them all in parallel
 * and returns an aggregated result array.
 */
export async function runAgentNode(
    ctx: SwarmExecutionContext,
    node: FlowNode,
    agents: SwarmAgent[],
): Promise<unknown> {
    if (agents.length === 0) {
        throw new Error(`No agents assigned to node "${node.id}" (${node.label})`);
    }

    if (agents.length === 1) {
        return runSingleAgent(ctx, node, agents[0]);
    }

    // Dynamic pool — run all agents in parallel
    const results = await Promise.all(
        agents.map(agent => runSingleAgent(ctx, node, agent)),
    );

    return results;
}

// =============================================
// SINGLE AGENT EXECUTION
// =============================================

/**
 * Run a single agent within a node:
 * 1. Resolve role and skills
 * 2. Build system prompt, tools, and user prompt
 * 3. Call LLM with tool loop
 * 4. Parse supervisor result if applicable
 */
async function runSingleAgent(
    ctx: SwarmExecutionContext,
    node: FlowNode,
    agent: SwarmAgent,
): Promise<unknown> {
    const startTime = Date.now();

    // ── 0. Resolve tile-AI config ─────────────────
    // Admin-set values from /admin/tile-ai-settings override per-call ones.
    // `enabled=false` is a hard stop — refuse to issue any swarm LLM calls.
    const tileCfg = await resolveTileAiConfig('swarm');
    if (!tileCfg.enabled) throw new TileAiDisabledError('swarm');

    // ── 1. Resolve role ───────────────────────────
    const role = await resolveRole(ctx, agent.role_id);
    if (!role) {
        throw new Error(`Role "${agent.role_id}" not found for agent "${agent.agent_name}"`);
    }

    // ── 2. Resolve skills ─────────────────────────
    const skills = await resolveSkills(ctx, agent.skill_ids);

    // ── 3. Build system prompt ────────────────────
    // Admin's tile-prompt fully replaces the per-role/per-skill assembly when set.
    const systemPrompt = tileCfg.systemPrompt ?? buildSystemPrompt(ctx, role, skills, agent);

    // ── 4. Build tools (incl. MCP-Tools, async since M3b-1) ─────────
    const built = await buildToolsForAgent(ctx, agent, role, node);
    const tools = built.tools;

    // ── 5. Load channel context (messages from subscribed channels) ──
    const channelContext = await loadChannelContext(agent.id);

    // ── 6. Build user prompt ──────────────────────
    const userPrompt = buildUserPrompt(ctx, node, agent, channelContext);

    // ── 6. Determine max steps ────────────────────
    const maxSteps = EFFORT_MAX_STEPS[agent.effort_level] ?? EFFORT_MAX_STEPS.standard;

    // ── 7. Update agent status to running ─────────
    await updateSwarmAgent(agent.id, {
        status: 'running',
        current_task: `Starting execution (max ${maxSteps} steps)`,
        last_activity: new Date().toISOString(),
    });

    // ── 8. Build messages array ───────────────────
    const messages: { role: 'user' | 'assistant'; content: string }[] = [];

    // If agent has context_summary from a previous run, prepend as exchange
    if (agent.context_summary) {
        messages.push(
            { role: 'user', content: 'Here is a summary of your previous work and context:' },
            { role: 'assistant', content: agent.context_summary },
        );
    }

    messages.push({ role: 'user', content: userPrompt });

    // ── 9. V3: Operator-Message Buffer ───────────────
    // Read operator messages addressed to this agent since the last activity tick
    const v3SinceIso = agent.last_activity ?? new Date(0).toISOString();
    const v3OpMessages = await getOperatorMessagesForAgent({
        swarmId: ctx.swarmId,
        agentId: agent.id,
        isLead: ctx.leadAgentId === agent.id,
        since: v3SinceIso,
    });

    // Inject as role:'user' messages at the end of the messages array for this tick
    const v3OpAsAi = v3OpMessages.map((m) => ({
        role: 'user' as const,
        content: m.target_type === 'lead'
            ? `[User-Direct-Message-To-Lead]: ${m.content}`
            : m.target_type === 'direct'
                ? `[User-Direct-Message]: ${m.content}`
                : `[Operator]: ${m.content}`,
    }));

    // ── 10. Call LLM ─────────────────────────────────
    // Resolution order: admin DB-set tile model → per-call ctx.modelId → code default.
    const modelId = tileCfg.modelIsExplicit ? tileCfg.model : (ctx.modelId || tileCfg.model);

    try {
        const result = await generateCompletionWithTools(
            modelId,
            [...messages, ...v3OpAsAi],
            systemPrompt,
            tools,
            {
                maxSteps,
                temperature: tileCfg.temperature,
                onStepFinish: async (step: any) => {
                    // Update agent's current_task with tool names from this step
                    const toolNames = step?.toolCalls
                        ?.map((tc: any) => tc.toolName || 'unknown')
                        ?.join(', ');

                    if (toolNames) {
                        await updateSwarmAgent(agent.id, {
                            current_task: `Using tools: ${toolNames}`,
                            last_activity: new Date().toISOString(),
                        });
                    }
                },
            },
        );

        // ── 11. On success ────────────────────────
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(agent.id, {
            status: 'done',
            current_task: null,
            last_output: result.text.slice(0, 4000), // Truncate for DB storage
            runtime_seconds: runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        // V3: aggregate LLM token cost on the workspace.
        // Foundry-Default-Rates für gpt-5.4: ~€0.0005/1k input, €0.0015/1k output.
        // Dies ist eine einfache Schätzung — in M3 ersetzen wir es mit einem
        // pro-Modell-Lookup, falls präzisere Abrechnung gewünscht ist.
        const inputCostEur = (result.usage.inputTokens / 1000) * 0.0005;
        const outputCostEur = (result.usage.outputTokens / 1000) * 0.0015;
        const llmCostEur = inputCostEur + outputCostEur;
        if (llmCostEur > 0) {
            await addLlmCost(ctx.swarmId, llmCostEur).catch(err => {
                console.warn('[agent-executor] addLlmCost failed:', err?.message);
            });
        }

        await addSwarmMessageV2(ctx.swarmId, agent.id, null, 'done',
            `Agent "${agent.agent_name}" completed in ${runtimeSeconds}s (${result.steps} step(s), ${result.toolCalls.length} tool call(s), ~€${llmCostEur.toFixed(4)} LLM).`,
        );

        // ── 12. Parse supervisor result if applicable ──
        if (node.config.is_supervisor) {
            return parseSupervisorResult(result.text);
        }

        return result.text;

    } catch (error: any) {
        // ── 13. On error ──────────────────────────
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(agent.id, {
            status: 'error',
            current_task: null,
            last_output: `Error: ${error?.message ?? 'Unknown error'}`,
            runtime_seconds: runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        // M2-Fix: surface the modelId in the error message so a Foundry
        // "deployment does not exist" error tells the operator WHICH deployment
        // is missing. Otherwise the user sees a generic Azure error and can't
        // pinpoint whether tileCfg, ctx, or the env-default is broken.
        const isDeploymentMissing = typeof error?.message === 'string' &&
            error.message.includes('API deployment for this resource does not exist');
        const errorWithModel = isDeploymentMissing
            ? `${error.message} [requested deployment: "${modelId}", source: ${tileCfg.modelIsExplicit ? 'tile-ai-settings' : 'env/code-default'}]`
            : error?.message;

        await addSwarmMessageV2(ctx.swarmId, agent.id, null, 'err',
            `Agent "${agent.agent_name}" failed after ${runtimeSeconds}s: ${errorWithModel}`,
        );

        throw error;
    } finally {
        // Always tear down any MCP-Connections we opened during tool-build,
        // success or failure. M3b-1 uses per-run connection lifetime — a pool
        // shared across runs is V4 polish.
        await built.dispose().catch((err) => {
            console.warn('[agent-executor] MCP dispose failed:', err?.message);
        });
    }
}

// =============================================
// CHANNEL CONTEXT
// =============================================

/**
 * Load recent messages from the agent's subscribed channels so they can be
 * injected into the user prompt before each LLM call.
 * Returns empty string when no subscriptions exist.
 */
async function loadChannelContext(agentId: string): Promise<string> {
    try {
        const messages = await getSubscribedChannelMessages(agentId, 30);
        if (messages.length === 0) return '';

        // DB returns newest-first; show chronologically for readability
        const chronological = [...messages].reverse();

        const lines = chronological.map((m) => {
            const who = m.from_agent_name ?? 'Operator';
            const channel = m.channel_name ?? '?';
            return `[#${channel}] ${who}: ${m.content}`;
        });
        return lines.join('\n');
    } catch (err) {
        console.warn('[agent-executor] Failed to load channel context:', err);
        return '';
    }
}

// =============================================
// ROLE & SKILL RESOLUTION
// =============================================

/**
 * Resolve an AgentRole — first from in-memory ctx.roles, then from DB.
 */
async function resolveRole(
    ctx: SwarmExecutionContext,
    roleId: string,
): Promise<AgentRole | null> {
    // Check in-memory cache first
    const cached = ctx.roles.find(r => r.id === roleId);
    if (cached) return cached;

    // Fall back to DB lookup
    const role = await getAgentRole(roleId);
    if (role) {
        ctx.roles.push(role); // Cache for future lookups
    }
    return role;
}

/**
 * Resolve multiple AgentSkills — first from in-memory ctx.skills, then from DB.
 */
async function resolveSkills(
    ctx: SwarmExecutionContext,
    skillIds: string[],
): Promise<AgentSkill[]> {
    if (!skillIds || skillIds.length === 0) return [];

    const resolved: AgentSkill[] = [];

    for (const skillId of skillIds) {
        // Check in-memory cache
        const cached = ctx.skills.find(s => s.id === skillId);
        if (cached) {
            resolved.push(cached);
            continue;
        }

        // Fall back to DB lookup
        const skill = await getAgentSkill(skillId);
        if (skill) {
            ctx.skills.push(skill); // Cache for future lookups
            resolved.push(skill);
        }
    }

    return resolved;
}

// =============================================
// PROMPT BUILDERS
// =============================================

/**
 * Build the complete system prompt for an agent.
 *
 * Composed of:
 * 1. Role system prompt (with placeholder substitution)
 * 2. Active skill snippets
 * 3. Agent-to-agent communication instructions
 */
function buildSystemPrompt(
    ctx: SwarmExecutionContext,
    role: AgentRole,
    skills: AgentSkill[],
    agent: SwarmAgent,
): string {
    // Start with role prompt, replace placeholders
    let prompt = role.system_prompt
        .replace(/\{mission\}/g, ctx.mission)
        .replace(/\{effort_level\}/g, agent.effort_level)
        .replace(/\{context\}/g, '');

    // Append skill snippets
    if (skills.length > 0) {
        prompt += '\n\n--- ACTIVE SKILLS ---\n';
        for (const skill of skills) {
            prompt += `\n### ${skill.name}\n${skill.prompt_snippet}\n`;
        }
    }

    // Append A2A communication instructions
    prompt += '\n\n--- COMMUNICATION ---\n';
    prompt += 'You can communicate with other agents in the swarm using these tools:\n';
    prompt += '- swarm_post_message: Send a direct or broadcast message (shared mailbox)\n';
    prompt += '- swarm_read_messages: Read messages addressed to you or broadcast\n';
    prompt += '- channel_list / channel_subscribe / channel_read / channel_post: Topic-scoped group chats\n';
    if (role.permissions.can_create_channels) {
        prompt += '- channel_create: Open a new topic channel and auto-subscribe yourself\n';
    }
    prompt += '\nUse shared mailbox for 1:1 coordination, channels for persistent topic threads.\n';
    prompt += 'Channel updates are injected into your prompt each run (see CHANNEL UPDATES section below).\n';

    // M2c: Append the user-supplied input_values as a structured context block
    // so every agent (Lead + Sub-Agents) can see the typed inputs the user
    // selected — including IDs (customer.id, repo.fullName, project.id) that
    // the resolved mission string drops. The block is only rendered when the
    // workspace was launched with non-empty input_values.
    if (ctx.inputValues && Object.keys(ctx.inputValues).length > 0) {
        prompt += '\n\n--- INPUT VALUES (vom Benutzer ausgewählt) ---\n';
        prompt += 'Strukturierte Inputs aus dem Team-Library-Form. Nutze sie wenn du IDs/Slugs/Details brauchst:\n';
        prompt += '```json\n';
        prompt += JSON.stringify(ctx.inputValues, null, 2);
        prompt += '\n```\n';
        prompt += 'Beim Spawnen von Sub-Agenten kannst du relevante Felder aus diesem Block in deren spawn_reason/context weitergeben.\n';
    }

    return prompt;
}

/**
 * Build the user prompt that frames the agent's task.
 *
 * Includes mission, role, effort level, iteration info, and working directory.
 */
function buildUserPrompt(
    ctx: SwarmExecutionContext,
    node: FlowNode,
    agent: SwarmAgent,
    channelContext?: string,
): string {
    const parts: string[] = [];

    // Mission
    parts.push(`## MISSION\n${ctx.mission}`);

    // Channel context — messages from subscribed channels since last run
    if (channelContext && channelContext.trim().length > 0) {
        parts.push(
            `## CHANNEL UPDATES\nMessages from channels you are subscribed to (most recent last):\n${channelContext}`,
        );
    }

    // Role
    parts.push(`## YOUR ROLE\n${node.label}`);

    // Effort level
    parts.push(`## EFFORT LEVEL\n${agent.effort_level} — adjust your depth and thoroughness accordingly.`);

    // Iteration info (for loop re-runs)
    const nodeState = ctx.flowState.node_states[node.id];
    const iteration = nodeState?.iteration ?? 0;

    if (iteration > 0) {
        parts.push(
            `## ITERATION ${iteration}\n` +
            `This is a re-run (iteration ${iteration}). ` +
            `Check messages for feedback from the previous round and address any issues raised.`,
        );
    }

    // Working directory
    if (ctx.gitRepoPath) {
        parts.push(`## WORKING DIRECTORY\n${ctx.gitRepoPath}`);
    }

    // Git branch
    if (ctx.gitBranch) {
        parts.push(`## GIT BRANCH\n${ctx.gitBranch}`);
    }

    // General instructions
    parts.push(
        '## INSTRUCTIONS\n' +
        'Use the tools available to you to accomplish your role in this mission. ' +
        'Communicate with other agents when you need information or want to share findings. ' +
        'Be thorough but efficient — focus on delivering high-quality results.',
    );

    return parts.join('\n\n');
}

// =============================================
// SUPERVISOR RESULT PARSING
// =============================================

/**
 * Parse a supervisor agent's text output into a structured verdict.
 *
 * Attempts to find JSON with `verdict` or `approved` fields.
 * Falls back to keyword-based detection.
 */
function parseSupervisorResult(
    text: string,
): { approved: boolean; feedback: string; text: string } {
    // Try to extract JSON from the response
    const jsonMatch = text.match(/\{[\s\S]*?"(?:verdict|approved)"[\s\S]*?\}/);

    if (jsonMatch) {
        try {
            const parsed = JSON.parse(jsonMatch[0]);

            // Handle { "verdict": "approve" | "reject", ... }
            if (parsed.verdict !== undefined) {
                const approved = parsed.verdict === 'approve' || parsed.verdict === 'approved';
                const feedback = parsed.feedback || parsed.reason || parsed.comments || '';
                return { approved, feedback: String(feedback), text };
            }

            // Handle { "approved": true | false, ... }
            if (parsed.approved !== undefined) {
                const approved = !!parsed.approved;
                const feedback = parsed.feedback || parsed.reason || parsed.comments || '';
                return { approved, feedback: String(feedback), text };
            }
        } catch {
            // JSON parse failed — fall through to keyword detection
        }
    }

    // Fallback: keyword-based detection
    const lowerText = text.toLowerCase();
    const rejectKeywords = ['reject', 'not approved', 'request_changes', 'request changes', 'needs revision'];
    const isRejected = rejectKeywords.some(keyword => lowerText.includes(keyword));

    return {
        approved: !isRejected,
        feedback: text,
        text,
    };
}
