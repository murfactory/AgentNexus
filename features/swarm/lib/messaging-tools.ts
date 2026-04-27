// =============================================
// Swarm V3 — Messaging Tools
// =============================================
// message_user (Agent → User), message_lead (Worker → Lead).
// Operator → Agent geht NICHT über ein Tool, sondern über
// /api/swarm/[id]/messages/operator (siehe Task in M3).
// =============================================

import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import sql from 'mssql';
import { getPool } from '@/shared/lib/db/sql-client';
import { addSwarmMessageV2 } from '@/shared/lib/db/swarm-v2-client';
import type { SwarmExecutionContext, SwarmAgent } from './types-v3';

export function createMessageUserTool(
    ctx: SwarmExecutionContext,
    agent: SwarmAgent,
): ToolSet[string] {
    const schema = z.object({
        content: z.string().describe('Nachricht an den User (Operator).'),
        urgency: z.enum(['info', 'question', 'blocked']).default('info')
            .describe('info=passive Statusmeldung; question=pausiert diesen Agent bis Antwort; blocked=pausiert den ganzen Run.'),
    });

    return tool({
        description: 'Sende eine Nachricht direkt an den User (Operator). Nutze sparsam.',
        inputSchema: zodSchema(schema),
        execute: async (args: z.infer<typeof schema>) => {
            const tag = args.urgency === 'info' ? 'info'
                : args.urgency === 'question' ? 'warn' : 'err';
            await addSwarmMessageV2(
                ctx.swarmId, agent.id, null, tag,
                `[→User|${args.urgency}] ${args.content}`,
            );

            if (args.urgency === 'question') {
                const pool = await getPool();
                await pool.request()
                    .input('id', sql.UniqueIdentifier, agent.id)
                    .input('s', sql.NVarChar, 'blocked')
                    .query(`UPDATE SwarmAgents SET status = @s WHERE id = @id`);
            } else if (args.urgency === 'blocked') {
                const pool = await getPool();
                await pool.request()
                    .input('id', sql.UniqueIdentifier, ctx.swarmId)
                    .query(`UPDATE SwarmWorkspaces SET status = 'paused' WHERE id = @id`);
            }
            return JSON.stringify({ success: true });
        },
    });
}

export function createMessageLeadTool(
    ctx: SwarmExecutionContext,
    agent: SwarmAgent,
): ToolSet[string] {
    const schema = z.object({
        content: z.string().describe('Nachricht an den Lead-Coordinator dieses Runs.'),
    });

    return tool({
        description: 'Schicke eine direkte Nachricht an den Lead-Coordinator (sichtbar nur für ihn).',
        inputSchema: zodSchema(schema),
        execute: async (args: z.infer<typeof schema>) => {
            if (!ctx.leadAgentId) {
                return JSON.stringify({ success: false, error: 'Kein Lead-Agent registriert.' });
            }
            await addSwarmMessageV2(
                ctx.swarmId, agent.id, ctx.leadAgentId, 'info',
                `[→Lead] ${args.content}`,
            );
            return JSON.stringify({ success: true });
        },
    });
}
