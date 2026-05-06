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
import { addSwarmMessageV2 } from '@/shared/lib/db/swarm-v2-client';
import { getMcpConnectionsByIds } from '@/shared/lib/db/swarm-v3-client';
import type {
    SwarmExecutionContext,
    SwarmAgent,
    AgentRole,
    FlowNode,
} from './types-v3';
import { createSpawnAgentTool } from './spawn-tool';
import { createMessageUserTool, createMessageLeadTool } from './messaging-tools';
import { connectMcp, type ConnectedMcp } from './mcp-bridge';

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
    ctx: SwarmExecutionContext,
    agent: SwarmAgent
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

function createSetEffortLevelTool(
    ctx: SwarmExecutionContext,
    agent: SwarmAgent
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
 * Result of buildToolsForAgent — the assembled `ToolSet` plus a `dispose()`
 * hook that the caller MUST invoke once the agent run finishes (success or
 * failure). `dispose` closes any MCP-Connections that were opened to load
 * external tools.
 */
export interface BuiltAgentTools {
    tools: ToolSet;
    dispose: () => Promise<void>;
}

/**
 * Build the complete tool set for an agent based on its role, skills,
 * and node-level permissions.
 *
 * 1. Collect allowed tool IDs from role.tool_ids + skill additional_tool_ids
 * 2. Filter the master registry to include only allowed tools
 * 3. Always add swarm coordination tools
 * 4. Conditionally add reset_context, spawn_agents, set_effort_level
 * 5. M3b-1: load MCP-tools for role.mcp_connection_ids ∪ skill.additional_mcp_ids
 *    and merge them into the tool-set with name-prefix `<connection-slug>.`.
 */
export async function buildToolsForAgent(
    ctx: SwarmExecutionContext,
    agent: SwarmAgent,
    role: AgentRole,
    node: FlowNode
): Promise<BuiltAgentTools> {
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
        tools.spawn_agent = createSpawnAgentTool(ctx, agent, role, node);
    }

    if (role.permissions.can_message_user || node.config.can_message_user) {
        tools.message_user = createMessageUserTool(ctx, agent);
    }

    if (ctx.leadAgentId && agent.id !== ctx.leadAgentId) {
        tools.message_lead = createMessageLeadTool(ctx, agent);
    }

    if (role.permissions.can_adjust_effort && node.config.can_adjust_effort) {
        tools.set_effort_level = createSetEffortLevelTool(ctx, agent);
    }

    // --- 5. M3b-1: load MCP-tools for role + skill connection-ids ----------
    // Role-level connection-ids are merged with each assigned skill's
    // additional_mcp_ids, then deduped by id. A failed connect for one
    // server doesn't break the others — we just emit a warning and skip it.
    const mcpHandles: ConnectedMcp[] = [];
    const mcpIdSet = new Set<string>(role.mcp_connection_ids ?? []);
    for (const skillId of agent.skill_ids) {
        const skill = ctx.skills.find((s) => s.id === skillId);
        if (skill?.additional_mcp_ids) {
            for (const mid of skill.additional_mcp_ids) mcpIdSet.add(mid);
        }
    }
    // M3b-Fix: Sub-Agents (vom Lead-Coord gespawnt) haben oft eine generische
    // Worker-Role ohne eigene MCP-Connections, brauchen aber die Tools die der
    // Lead nutzt — sonst sagt z.B. ein Builder "habe keine GitHub-Tools",
    // obwohl der Lead ihn genau dafür gespawnt hat. Lead-MCP-IDs werden hier
    // additiv ans mcpIdSet gehängt für jeden Nicht-Lead-Agent.
    if (ctx.leadAgentId && agent.id !== ctx.leadAgentId) {
        const leadAgent = ctx.agents.find(a => a.id === ctx.leadAgentId);
        const leadRole = leadAgent ? ctx.roles.find(r => r.id === leadAgent.role_id) : null;
        if (leadRole?.mcp_connection_ids) {
            for (const mid of leadRole.mcp_connection_ids) mcpIdSet.add(mid);
        }
    }
    const mcpIds = Array.from(mcpIdSet).filter(Boolean);

    if (mcpIds.length > 0) {
        const conns = await getMcpConnectionsByIds(mcpIds);
        const enabled = conns.filter(c => c.is_enabled);
        const settled = await Promise.allSettled(enabled.map(connectMcp));
        for (let i = 0; i < settled.length; i++) {
            const r = settled[i];
            if (r.status === 'fulfilled') {
                Object.assign(tools, r.value.tools);
                mcpHandles.push(r.value);
            } else {
                const cName = enabled[i]?.name ?? '?';
                const reason = r.reason instanceof Error ? r.reason.message : String(r.reason);
                console.warn(`[mcp-bridge] connect to "${cName}" failed:`, reason);
                addSwarmMessageV2(ctx.swarmId, agent.id, null, 'warn',
                    `MCP-Connection "${cName}" konnte nicht aufgebaut werden: ${reason}`,
                ).catch(() => { /* best-effort */ });
            }
        }
    }

    return {
        tools,
        dispose: async () => {
            await Promise.allSettled(mcpHandles.map(h => h.close()));
        },
    };
}
