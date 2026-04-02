import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import {
    addSwarmMessage,
    getSwarmMessages,
    updateSwarmTask,
    updateSwarmAgent,
    checkFileOwnership,
} from '@/shared/lib/db/swarm-client';
import type { SwarmMessageSeverity } from '@/features/swarm/lib/types';

/**
 * Creates swarm-specific tools bound to a particular swarm + agent context.
 */
export function createSwarmTools(swarmId: string, agentId: string): ToolSet {
    const postMessageSchema = z.object({
        content: z.string().describe('The message content'),
        severity: z.enum(['info', 'warn', 'err', 'done']).default('info').describe('Message severity'),
        toAgentId: z.string().nullable().default(null).describe('Target agent ID, or null for broadcast to all'),
    });

    const readMessagesSchema = z.object({
        limit: z.number().default(20).describe('Max messages to read'),
    });

    const updateTaskSchema = z.object({
        taskId: z.string().describe('The task ID to update'),
        status: z.enum(['in_progress', 'in_review', 'complete', 'cancelled']).describe('New task status'),
        result: z.string().optional().describe('Result or summary of completed work'),
    });

    const claimFileSchema = z.object({
        filePath: z.string().describe('The file path to check ownership for'),
    });

    const updateStatusSchema = z.object({
        status: z.enum(['running', 'blocked', 'done', 'error']).describe('Your current status'),
        currentTask: z.string().optional().describe('Description of what you are currently doing'),
        lastOutput: z.string().optional().describe('Latest output or progress message'),
    });

    return {
        swarm_post_message: tool({
            description: 'Post a message to the swarm shared mailbox. Use this to communicate with the coordinator or other agents. Set toAgentId to null for broadcast.',
            inputSchema: zodSchema(postMessageSchema),
            execute: async ({ content, severity, toAgentId }: z.infer<typeof postMessageSchema>) => {
                const msg = await addSwarmMessage(
                    swarmId,
                    agentId,
                    toAgentId,
                    severity as SwarmMessageSeverity,
                    content
                );
                return JSON.stringify({ success: true, messageId: msg.id });
            },
        }),

        swarm_read_messages: tool({
            description: 'Read recent messages from the swarm mailbox addressed to you or broadcast to all agents.',
            inputSchema: zodSchema(readMessagesSchema),
            execute: async ({ limit }: z.infer<typeof readMessagesSchema>) => {
                const messages = await getSwarmMessages(swarmId, { agentId, limit });
                return JSON.stringify(messages.map(m => ({
                    from: m.from_agent_name || 'Operator',
                    severity: m.severity,
                    content: m.content,
                    time: m.created_at,
                })));
            },
        }),

        swarm_update_task: tool({
            description: 'Update the status of a task you are working on.',
            inputSchema: zodSchema(updateTaskSchema),
            execute: async ({ taskId, status, result }: z.infer<typeof updateTaskSchema>) => {
                const task = await updateSwarmTask(taskId, { status, result });
                return JSON.stringify({ success: !!task, taskId, status });
            },
        }),

        swarm_claim_file: tool({
            description: 'Check if you can claim ownership of a file before modifying it. Returns whether the file is available.',
            inputSchema: zodSchema(claimFileSchema),
            execute: async ({ filePath }: z.infer<typeof claimFileSchema>) => {
                const result = await checkFileOwnership(swarmId, agentId, filePath);
                if (result.owned) {
                    return JSON.stringify({ available: true, message: `File ${filePath} is available for you.` });
                }
                return JSON.stringify({ available: false, message: `File ${filePath} is owned by ${result.owner}. Choose a different approach.` });
            },
        }),

        swarm_update_status: tool({
            description: 'Update your own agent status and current task description.',
            inputSchema: zodSchema(updateStatusSchema),
            execute: async ({ status, currentTask, lastOutput }: z.infer<typeof updateStatusSchema>) => {
                await updateSwarmAgent(agentId, {
                    status,
                    current_task: currentTask,
                    last_output: lastOutput,
                    last_activity: new Date().toISOString(),
                });
                return JSON.stringify({ success: true });
            },
        }),
    };
}
