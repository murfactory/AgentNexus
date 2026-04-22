// =============================================
// Agent Swarm V2 – Tool Registry
// =============================================
// Dynamically assembles tool sets for agents based on their role's
// tool_ids, skill additional_tool_ids, and node permissions.
// =============================================

import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import sql from 'mssql';
import {
    webSearchTool,
    webReadTool,
    fileReadTool,
    fileWriteTool,
    listFilesTool,
    searchFilesTool,
    generatePdfTool,
    generateMarkdownTool,
} from '@/shared/lib/tools/agent-tools';
import { createSwarmTools } from '@/shared/lib/tools/swarm-tools';
import { createSwarmV2Tools } from '@/shared/lib/tools/swarm-v2-tools';
import { getPool } from '@/shared/lib/db/sql-client';
import { addSwarmMessageV2, createSwarmAgentV2 } from '@/shared/lib/db/swarm-v2-client';
import type {
    SwarmExecutionContextV2,
    SwarmAgentV2,
    AgentRole,
    FlowNode,
} from './types-v2';

// =============================================
// MASTER TOOL REGISTRY
// =============================================

/**
 * All available agent tools indexed by their canonical string ID.
 * Roles reference these IDs in their `tool_ids` arrays.
 */
const TOOL_REGISTRY: Record<string, ToolSet[string]> = {
    web_search: webSearchTool,
    web_read: webReadTool,
    read_file: fileReadTool,
    write_file: fileWriteTool,
    list_files: listFilesTool,
    search_files: searchFilesTool,
    generate_pdf: generatePdfTool,
    generate_markdown: generateMarkdownTool,
};

// =============================================
// INTERNAL HELPERS
// =============================================

/**
 * Direct DB update for V2-specific agent fields that the V1
 * `updateSwarmAgent` does not expose (context_summary, effort_level).
 */
async function updateAgentField(
    agentId: string,
    field: 'context_summary' | 'effort_level',
    value: string
): Promise<void> {
    const pool = await getPool();
    const column = field; // column name matches field name
    await pool.request()
        .input('id', sql.UniqueIdentifier, agentId)
        .input('val', sql.NVarChar, value)
        .query(`UPDATE SwarmAgents SET ${column} = @val WHERE id = @id`);
}

// =============================================
// CUSTOM TOOL FACTORIES
// =============================================

function createResetContextTool(
    ctx: SwarmExecutionContextV2,
    agent: SwarmAgentV2
): ToolSet[string] {
    const schema = z.object({
        summary: z.string().describe(
            'A concise summary of your key findings and progress so far. ' +
            'Your conversation will be cleared and restarted with just this summary.'
        ),
    });

    return tool({
        description:
            'Reset your context. Provide a summary of your key findings. ' +
            'Your conversation will be cleared and restarted with just this summary.',
        inputSchema: zodSchema(schema),
        execute: async ({ summary }: z.infer<typeof schema>) => {
            await updateAgentField(agent.id, 'context_summary', summary);

            await addSwarmMessageV2(
                ctx.swarmId,
                agent.id,
                null,
                'info',
                `[Context Reset] ${agent.agent_name} saved context summary and will restart.`
            );

            return JSON.stringify({
                success: true,
                message: 'Context will be reset on next execution step.',
            });
        },
    });
}

function createSpawnAgentsTool(
    ctx: SwarmExecutionContextV2,
    agent: SwarmAgentV2,
    node: FlowNode
): ToolSet[string] {
    const maxSpawn = node.config.max_spawn ?? ctx.maxSpawnableAgents;

    const schema = z.object({
        agents: z.array(
            z.object({
                role_id: z.string().describe('The role ID for the new agent'),
                skill_ids: z.array(z.string()).optional().describe('Optional skill IDs to assign'),
                task_description: z.string().describe('What this agent should work on'),
            })
        ).describe('Array of agent specifications to spawn'),
    });

    return tool({
        description:
            `Spawn new sub-agents to help with your task. Max ${maxSpawn} agents.`,
        inputSchema: zodSchema(schema),
        execute: async ({ agents: specs }: z.infer<typeof schema>) => {
            // Count existing dynamic agents spawned by this agent
            const existingCount = ctx.agents.filter(
                (a) => a.spawned_by_agent_id === agent.id && a.is_dynamic
            ).length;

            const remaining = maxSpawn - existingCount;
            if (remaining <= 0) {
                return JSON.stringify({
                    success: false,
                    error: `Spawn limit reached. You have already spawned ${existingCount}/${maxSpawn} agents.`,
                });
            }

            const toSpawn = specs.slice(0, remaining);
            const spawned: { id: string; name: string }[] = [];

            // Determine next agent index
            const maxIndex = ctx.agents.reduce(
                (max, a) => Math.max(max, a.agent_index),
                0
            );

            for (let i = 0; i < toSpawn.length; i++) {
                const spec = toSpawn[i];

                // Validate role exists
                const role = ctx.roles.find((r) => r.id === spec.role_id);
                if (!role) {
                    continue; // skip unknown roles
                }

                const agentIndex = maxIndex + i + 1;
                const agentName = `${role.name}-dyn-${agentIndex}`;

                const newAgent = await createSwarmAgentV2({
                    swarmId: ctx.swarmId,
                    roleId: spec.role_id,
                    agentName,
                    agentIndex,
                    skillIds: spec.skill_ids,
                    effortLevel: ctx.effortLevel,
                    flowNodeId: node.id,
                    spawnedByAgentId: agent.id,
                    isDynamic: true,
                });

                spawned.push({ id: newAgent.id, name: newAgent.agent_name });

                // Also add to the in-memory context so subsequent spawns
                // within the same call see the updated count
                ctx.agents.push(newAgent);
            }

            await addSwarmMessageV2(
                ctx.swarmId,
                agent.id,
                null,
                'info',
                `[Spawn] ${agent.agent_name} spawned ${spawned.length} sub-agent(s): ${spawned.map((s) => s.name).join(', ')}`
            );

            return JSON.stringify({
                success: true,
                spawned,
                ...(specs.length > toSpawn.length
                    ? { warning: `Only ${toSpawn.length} of ${specs.length} agents spawned due to limit.` }
                    : {}),
            });
        },
    });
}

function createSetEffortLevelTool(
    ctx: SwarmExecutionContextV2,
    agent: SwarmAgentV2
): ToolSet[string] {
    const schema = z.object({
        level: z.enum(['quick', 'standard', 'thorough', 'max']).describe(
            'The effort level to set'
        ),
        agent_id: z.string().optional().describe(
            'Target agent ID. Omit to adjust your own effort level.'
        ),
    });

    return tool({
        description:
            'Adjust the effort level for yourself or a sub-agent.',
        inputSchema: zodSchema(schema),
        execute: async ({ level, agent_id }: z.infer<typeof schema>) => {
            const targetId = agent_id ?? agent.id;

            // Verify the target agent exists and is either self or a sub-agent
            if (targetId !== agent.id) {
                const target = ctx.agents.find((a) => a.id === targetId);
                if (!target) {
                    return JSON.stringify({
                        success: false,
                        error: `Agent ${targetId} not found.`,
                    });
                }
                if (target.spawned_by_agent_id !== agent.id) {
                    return JSON.stringify({
                        success: false,
                        error: 'You can only adjust effort for yourself or your sub-agents.',
                    });
                }
            }

            await updateAgentField(targetId, 'effort_level', level);

            return JSON.stringify({
                success: true,
                agent_id: targetId,
                new_level: level,
            });
        },
    });
}

// =============================================
// MAIN EXPORT
// =============================================

/**
 * Build the complete tool set for an agent based on its role, skills,
 * and node-level permissions.
 *
 * 1. Collect allowed tool IDs from role.tool_ids + skill additional_tool_ids
 * 2. Filter the master registry to include only allowed tools
 * 3. Always add swarm coordination tools
 * 4. Conditionally add reset_context, spawn_agents, set_effort_level
 */
export function buildToolsForAgent(
    ctx: SwarmExecutionContextV2,
    agent: SwarmAgentV2,
    role: AgentRole,
    node: FlowNode
): ToolSet {
    // --- 1. Collect allowed tool IDs ---
    const allowedIds = new Set<string>(role.tool_ids);

    // Add tool IDs from the agent's assigned skills
    for (const skillId of agent.skill_ids) {
        const skill = ctx.skills.find((s) => s.id === skillId);
        if (skill) {
            for (const toolId of skill.additional_tool_ids) {
                allowedIds.add(toolId);
            }
        }
    }

    // --- 2. Filter master registry ---
    const tools: ToolSet = {};
    for (const toolId of allowedIds) {
        const t = TOOL_REGISTRY[toolId];
        if (t) {
            tools[toolId] = t;
        }
    }

    // --- 3. Always add swarm coordination tools ---
    const swarmTools = createSwarmTools(ctx.swarmId, agent.id);
    Object.assign(tools, swarmTools);

    // --- 3b. Add V2 tools (code execution + git when available + channels) ---
    const gitConfig = (ctx.gitRepoPath && ctx.gitBranch)
        ? { repoPath: ctx.gitRepoPath, branch: ctx.gitBranch }
        : undefined;
    const canCreateChannels = !!(
        role.permissions.can_create_channels && node.config.can_create_channels !== false
    );
    const swarmV2Tools = createSwarmV2Tools(
        ctx.swarmId,
        agent.id,
        gitConfig,
        { canCreateChannels },
    );
    Object.assign(tools, swarmV2Tools);

    // --- 4. Conditionally add permission-gated tools ---
    if (role.permissions.can_reset_context) {
        tools.reset_context = createResetContextTool(ctx, agent);
    }

    if (role.permissions.can_spawn_agents && node.config.can_spawn_agents) {
        tools.spawn_agents = createSpawnAgentsTool(ctx, agent, node);
    }

    if (role.permissions.can_adjust_effort && node.config.can_adjust_effort) {
        tools.set_effort_level = createSetEffortLevelTool(ctx, agent);
    }

    return tools;
}
