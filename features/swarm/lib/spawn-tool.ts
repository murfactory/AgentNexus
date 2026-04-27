// =============================================
// Swarm V3 — spawn_agent Tool
// =============================================
// Single-target spawn (V2 hatte plural). Mit Scope, Reason,
// Cycle-Detection und Permission-Check.
// =============================================

import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import { spawnAgentRow } from '@/shared/lib/db/swarm-v3-client';
import { addSwarmMessageV2 } from '@/shared/lib/db/swarm-v2-client';
import type {
    SwarmExecutionContext,
    SwarmAgent,
    AgentRole,
    FlowNode,
} from './types-v3';
import crypto from 'node:crypto';

/**
 * Compute a stable hash of a spawn-spec for cycle-detection.
 */
function specHash(roleId: string, initialTask: string | undefined): string {
    const norm = `${roleId}|${(initialTask ?? '').trim().toLowerCase().replace(/\s+/g, ' ')}`;
    return crypto.createHash('sha256').update(norm).digest('hex').slice(0, 16);
}

function depthOf(agent: SwarmAgent, ctx: SwarmExecutionContext): number {
    let depth = 0;
    let cur: SwarmAgent | undefined = agent;
    while (cur?.spawned_by_agent_id) {
        depth += 1;
        if (depth > 32) return depth;
        cur = ctx.agents.find((a) => a.id === cur!.spawned_by_agent_id);
    }
    return depth;
}

function ancestorsOf(agent: SwarmAgent, ctx: SwarmExecutionContext): SwarmAgent[] {
    const acc: SwarmAgent[] = [];
    let cur: SwarmAgent | undefined = agent;
    while (cur?.spawned_by_agent_id) {
        const parent = ctx.agents.find((a) => a.id === cur!.spawned_by_agent_id);
        if (!parent) break;
        acc.push(parent);
        cur = parent;
    }
    return acc;
}

export function createSpawnAgentTool(
    ctx: SwarmExecutionContext,
    caller: SwarmAgent,
    callerRole: AgentRole,
    callerNode: FlowNode | null,
): ToolSet[string] {
    const schema = z.object({
        role_id: z.string().describe('Role-ID des zu spawnenden Agents (UUID)'),
        skill_ids: z.array(z.string()).optional().default([]).describe('Optional: Skill-IDs'),
        agent_name: z.string().describe('Anzeige-Name z.B. "Frontend-Coord", "Sec-Scanner-1"'),
        scope_label: z.string().optional().describe('Optional: "Frontend" / "Backend" usw.'),
        scope_paths: z.array(z.string()).optional().describe('Optional: ["app/", "components/"]'),
        reason: z.string().describe('Begründung (audit + UI tooltip)'),
        initial_task: z.string().optional().describe('Optionale erste Aufgabe in Worten'),
        parent_channel: z.string().optional().describe('Channel-ID dem der gespawnte Agent beitritt'),
        effort_level: z.enum(['quick', 'standard', 'thorough', 'max']).optional(),
    });

    return tool({
        description:
            'Spawn ein neues Agent-Mitglied (Coordinator oder Worker). Maximal eines pro Call. ' +
            'Nutze mehrere Calls für mehrere Spawns.',
        inputSchema: zodSchema(schema),
        execute: async (args: z.infer<typeof schema>) => {
            // 1) allowed_spawn_role_ids check
            const allowed = caller.allowed_spawn_role_ids
                ?? callerNode?.config?.allowed_spawn_role_ids
                ?? [];
            const isWildcard = allowed.includes('*');
            if (!isWildcard && !allowed.includes(args.role_id)) {
                return JSON.stringify({
                    success: false,
                    error: `Role ${args.role_id} ist nicht in deiner allowed_spawn_role_ids-Liste.`,
                });
            }

            // 2) workspace cap
            if (ctx.agents.length + 1 > ctx.maxSpawnableAgents) {
                return JSON.stringify({
                    success: false,
                    error: `Workspace cap reached: ${ctx.agents.length}/${ctx.maxSpawnableAgents}`,
                });
            }

            // 3) depth cap
            const callerDepth = depthOf(caller, ctx);
            const maxDepth = callerNode?.config?.max_spawn_depth ?? 3;
            if (callerDepth + 1 > maxDepth) {
                return JSON.stringify({
                    success: false,
                    error: `Spawn-Tiefe überschritten (caller-depth=${callerDepth}, max=${maxDepth}).`,
                });
            }

            // 4) per-node cap
            const perNodeCap = callerNode?.config?.max_spawn_per_node ?? 5;
            const directChildren = ctx.agents.filter((a) => a.spawned_by_agent_id === caller.id).length;
            if (directChildren + 1 > perNodeCap) {
                return JSON.stringify({
                    success: false,
                    error: `Per-node spawn-cap erreicht (${directChildren}/${perNodeCap}).`,
                });
            }

            // 5) skills compatibility
            const role = ctx.roles.find((r) => r.id === args.role_id);
            if (!role) {
                return JSON.stringify({
                    success: false,
                    error: `Role ${args.role_id} nicht in ctx.roles gefunden.`,
                });
            }
            for (const sid of args.skill_ids ?? []) {
                const skill = ctx.skills.find((s) => s.id === sid);
                if (!skill) continue;
                if (skill.compatible_role_ids && !skill.compatible_role_ids.includes(args.role_id)) {
                    return JSON.stringify({
                        success: false,
                        error: `Skill ${skill.name} ist nicht kompatibel mit Role ${role.name}.`,
                    });
                }
            }

            // 6) cycle detection
            const newHash = specHash(args.role_id, args.initial_task);
            const ancestors = ancestorsOf(caller, ctx);
            const ancestorHashes = ancestors.map((a) =>
                specHash(a.role_id, a.current_task ?? undefined),
            );
            if (ancestorHashes.includes(newHash)) {
                return JSON.stringify({
                    success: false,
                    error: 'Cycle detected — derselbe (role, task) existiert in deiner Spawn-Kette.',
                });
            }

            // 7) insert + memory-context update
            const nextIndex = ctx.agents.reduce(
                (max, a) => Math.max(max, a.agent_index),
                0,
            ) + 1;

            const newAgent = await spawnAgentRow({
                swarmId: ctx.swarmId,
                roleId: args.role_id,
                agentName: args.agent_name,
                agentIndex: nextIndex,
                skillIds: args.skill_ids ?? [],
                spawnedByAgentId: caller.id,
                flowNodeId: callerNode?.id ?? null,
                spawnReason: args.reason,
                scopeLabel: args.scope_label ?? null,
                scopePaths: args.scope_paths ?? null,
                allowedSpawnRoleIds: caller.allowed_spawn_role_ids ?? allowed,
                effortLevel: args.effort_level ?? caller.effort_level ?? ctx.effortLevel,
            });
            ctx.agents.push(newAgent);

            await addSwarmMessageV2(
                ctx.swarmId,
                caller.id,
                null,
                'info',
                `[Spawn] ${caller.agent_name} → ${newAgent.agent_name} (${role.name}). Reason: ${args.reason}`,
            );

            return JSON.stringify({
                success: true,
                agent_id: newAgent.id,
                agent_name: newAgent.agent_name,
            });
        },
    });
}
