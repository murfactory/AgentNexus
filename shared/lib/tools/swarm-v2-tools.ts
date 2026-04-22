import { tool, zodSchema, type ToolSet } from 'ai';
import { z } from 'zod';
import { executeCode } from '@/shared/lib/aci/aci-execution-service';
import {
    getCodeExecution,
    getCodeExecutions,
    getChannels,
    createChannel,
    subscribeChannel,
    getChannelMessages,
    addSwarmMessageV2,
} from '@/shared/lib/db/swarm-v2-client';
import {
    commitAgentChanges,
    getFileContent,
    getDiff,
    getCommitLog,
} from '@/shared/lib/git/swarm-git-service';

// =============================================
// SCHEMAS
// =============================================

const executeCodeSchema = z.object({
    language: z.enum(['python', 'javascript', 'shell']).describe('The programming language to execute'),
    code: z.string().describe('The source code to execute'),
    timeout_seconds: z.number().optional().default(30).describe('Maximum execution time in seconds (max 300)'),
    input_files: z.array(z.object({
        name: z.string().describe('File name'),
        content: z.string().describe('File content'),
    })).optional().describe('Optional input files available to the code at /app/input/'),
});

const readExecutionSchema = z.object({
    execution_id: z.string().describe('The ID of a previous code execution'),
});

const reExecuteSchema = z.object({
    execution_id: z.string().describe('The ID of the original code execution to re-run'),
    code_modifications: z.string().optional().describe('If provided, replaces the original source code'),
});

const listExecutionsSchema = z.object({
    agent_id: z.string().optional().describe('Filter by agent ID'),
    task_id: z.string().optional().describe('Filter by task ID'),
    language: z.enum(['python', 'javascript', 'shell']).optional().describe('Filter by language'),
});

const gitCommitSchema = z.object({
    message: z.string().describe('Commit message describing the changes'),
    files: z.array(z.string()).optional().describe('Specific files to stage. If omitted, all changes are staged.'),
});

const gitReadFileSchema = z.object({
    path: z.string().describe('Path to the file within the repository'),
    ref: z.string().optional().describe('Git ref (branch, tag, or SHA) to read from. Defaults to the swarm branch.'),
});

const gitDiffSchema = z.object({
    from_ref: z.string().describe('Starting git ref (branch, tag, or SHA)'),
    to_ref: z.string().describe('Ending git ref (branch, tag, or SHA)'),
});

const gitLogSchema = z.object({
    max_entries: z.number().optional().default(20).describe('Maximum number of log entries to return'),
});

const channelCreateSchema = z.object({
    name: z.string().describe('Short channel name, e.g. "design-review" or "api-coordination"'),
    description: z.string().optional().describe('Optional description of the channel purpose'),
});

const channelSubscribeSchema = z.object({
    channel_id: z.string().describe('ID of the channel to subscribe this agent to'),
});

const channelPostSchema = z.object({
    channel_id: z.string().describe('Target channel ID'),
    content: z.string().describe('Message body'),
});

const channelReadSchema = z.object({
    channel_id: z.string().describe('Channel ID to read messages from'),
    limit: z.number().optional().default(30).describe('Max messages to return'),
});

const channelListSchema = z.object({});

// =============================================
// FACTORY
// =============================================

/**
 * Creates swarm v2 tools for code execution and git operations,
 * bound to a particular swarm + agent context.
 *
 * Git tools are only included when `gitConfig` is provided.
 */
export function createSwarmV2Tools(
    swarmId: string,
    agentId: string,
    gitConfig?: { repoPath: string; branch: string },
    options?: { canCreateChannels?: boolean },
): ToolSet {
    const tools: ToolSet = {};

    // -----------------------------------------
    // Code Execution Tools
    // -----------------------------------------

    tools.execute_code = tool({
        description:
            'Execute code in a sandboxed container. Supports Python, JavaScript, and Shell.',
        inputSchema: zodSchema(executeCodeSchema),
        execute: async (params: z.infer<typeof executeCodeSchema>) => {
            try {
                const result = await executeCode({
                    swarmId,
                    agentId,
                    language: params.language,
                    code: params.code,
                    timeoutSeconds: params.timeout_seconds,
                    inputFiles: params.input_files,
                });
                return JSON.stringify({
                    execution_id: result.executionId,
                    stdout: result.stdout,
                    stderr: result.stderr,
                    exit_code: result.exitCode,
                    runtime_ms: result.runtimeMs,
                    cost_eur: result.estimatedCostEur,
                });
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    tools.read_execution = tool({
        description: 'Read the results of a previous code execution by ID.',
        inputSchema: zodSchema(readExecutionSchema),
        execute: async ({ execution_id }: z.infer<typeof readExecutionSchema>) => {
            try {
                const execution = await getCodeExecution(execution_id);
                if (!execution) {
                    return JSON.stringify({ error: `Execution ${execution_id} not found` });
                }
                return JSON.stringify({
                    execution_id: execution.id,
                    language: execution.language,
                    code: execution.source_code,
                    stdout: execution.stdout,
                    stderr: execution.stderr,
                    exit_code: execution.exit_code,
                    output_files: execution.output_files,
                    runtime_ms: execution.runtime_ms,
                    created_at: execution.created_at,
                });
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    tools.re_execute = tool({
        description:
            'Re-run a previous code execution, optionally with modifications to the source code.',
        inputSchema: zodSchema(reExecuteSchema),
        execute: async ({ execution_id, code_modifications }: z.infer<typeof reExecuteSchema>) => {
            try {
                // Fetch the original execution
                const original = await getCodeExecution(execution_id);
                if (!original) {
                    return JSON.stringify({ error: `Execution ${execution_id} not found` });
                }

                // Use modified code if provided, otherwise re-use original
                const code = code_modifications ?? original.source_code;

                const result = await executeCode({
                    swarmId,
                    agentId,
                    taskId: original.task_id ?? undefined,
                    language: original.language,
                    code,
                    inputFiles: original.input_files ?? undefined,
                    timeoutSeconds: 30,
                    resourceConfig: original.resource_config
                        ? {
                            vcpu: original.resource_config.vcpu,
                            memoryGb: original.resource_config.memory_gb,
                        }
                        : undefined,
                });

                return JSON.stringify({
                    execution_id: result.executionId,
                    stdout: result.stdout,
                    stderr: result.stderr,
                    exit_code: result.exitCode,
                    runtime_ms: result.runtimeMs,
                    cost_eur: result.estimatedCostEur,
                });
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    tools.list_executions = tool({
        description: 'List code executions for this swarm.',
        inputSchema: zodSchema(listExecutionsSchema),
        execute: async (filters: z.infer<typeof listExecutionsSchema>) => {
            try {
                const executions = await getCodeExecutions(swarmId, {
                    agent_id: filters.agent_id,
                    task_id: filters.task_id,
                    language: filters.language,
                });
                return JSON.stringify(
                    executions.map((e) => ({
                        execution_id: e.id,
                        agent_name: e.agent_name ?? null,
                        language: e.language,
                        exit_code: e.exit_code,
                        runtime_ms: e.runtime_ms,
                        created_at: e.created_at,
                    })),
                );
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    // -----------------------------------------
    // Git Tools (only if gitConfig provided)
    // -----------------------------------------

    if (gitConfig) {
        const { repoPath, branch } = gitConfig;

        tools.git_commit = tool({
            description: "Commit changes to the swarm's git branch.",
            inputSchema: zodSchema(gitCommitSchema),
            execute: async ({ message, files }: z.infer<typeof gitCommitSchema>) => {
                try {
                    const sha = await commitAgentChanges(
                        repoPath,
                        branch,
                        agentId,   // agentName — used as commit author
                        message,   // taskTitle — used in commit message body
                        '',        // swarmName — not available here, pass empty
                        0,         // iteration — not tracked at tool level
                        files,
                    );
                    if (!sha) {
                        return JSON.stringify({ message: 'Nothing to commit — no changes detected.' });
                    }
                    return JSON.stringify({ sha, message: 'Committed successfully' });
                } catch (err) {
                    return JSON.stringify({
                        error: err instanceof Error ? err.message : String(err),
                    });
                }
            },
        });

        tools.git_read_file = tool({
            description: 'Read a file from the git repository.',
            inputSchema: zodSchema(gitReadFileSchema),
            execute: async ({ path, ref }: z.infer<typeof gitReadFileSchema>) => {
                try {
                    const content = await getFileContent(repoPath, ref ?? branch, path);
                    return JSON.stringify({ content });
                } catch (err) {
                    return JSON.stringify({
                        error: err instanceof Error ? err.message : String(err),
                    });
                }
            },
        });

        tools.git_diff = tool({
            description: 'Get diff between two git refs (branches, tags, or SHAs).',
            inputSchema: zodSchema(gitDiffSchema),
            execute: async ({ from_ref, to_ref }: z.infer<typeof gitDiffSchema>) => {
                try {
                    const diff = await getDiff(repoPath, from_ref, to_ref);
                    return JSON.stringify({ diff });
                } catch (err) {
                    return JSON.stringify({
                        error: err instanceof Error ? err.message : String(err),
                    });
                }
            },
        });

        tools.git_log = tool({
            description: 'Get recent commit log.',
            inputSchema: zodSchema(gitLogSchema),
            execute: async ({ max_entries }: z.infer<typeof gitLogSchema>) => {
                try {
                    const commits = await getCommitLog(repoPath, branch, max_entries);
                    return JSON.stringify({ commits });
                } catch (err) {
                    return JSON.stringify({
                        error: err instanceof Error ? err.message : String(err),
                    });
                }
            },
        });
    }

    // -----------------------------------------
    // Channel Tools (always available)
    // -----------------------------------------

    tools.channel_list = tool({
        description:
            'List all communication channels in this swarm. Each channel is a topic-scoped group chat between agents.',
        inputSchema: zodSchema(channelListSchema),
        execute: async () => {
            try {
                const channels = await getChannels(swarmId);
                return JSON.stringify(
                    channels.map((c) => ({
                        id: c.id,
                        name: c.name,
                        description: c.description,
                        subscriber_count: c.subscriber_count,
                    })),
                );
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    tools.channel_subscribe = tool({
        description:
            'Subscribe yourself to a channel. Messages posted there will be visible in your context on subsequent runs.',
        inputSchema: zodSchema(channelSubscribeSchema),
        execute: async ({ channel_id }: z.infer<typeof channelSubscribeSchema>) => {
            try {
                await subscribeChannel(channel_id, agentId);
                return JSON.stringify({ success: true, channel_id });
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    tools.channel_post = tool({
        description:
            'Post a message to a channel. All subscribed agents will see the message.',
        inputSchema: zodSchema(channelPostSchema),
        execute: async ({ channel_id, content }: z.infer<typeof channelPostSchema>) => {
            try {
                await addSwarmMessageV2(
                    swarmId,
                    agentId,
                    null,
                    'info',
                    content,
                    { channelId: channel_id, messageType: 'channel' },
                );
                return JSON.stringify({ success: true });
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    tools.channel_read = tool({
        description:
            'Read recent messages from a channel. Useful for catching up on discussion you were not present for.',
        inputSchema: zodSchema(channelReadSchema),
        execute: async ({ channel_id, limit }: z.infer<typeof channelReadSchema>) => {
            try {
                const messages = await getChannelMessages(channel_id);
                const recent = messages.slice(-(limit ?? 30));
                return JSON.stringify(
                    recent.map((m) => ({
                        from: m.from_agent_name ?? 'Operator',
                        role: m.from_agent_role_name ?? null,
                        severity: m.severity,
                        content: m.content,
                        time: m.created_at,
                    })),
                );
            } catch (err) {
                return JSON.stringify({
                    error: err instanceof Error ? err.message : String(err),
                });
            }
        },
    });

    if (options?.canCreateChannels) {
        tools.channel_create = tool({
            description:
                'Create a new communication channel for a specific topic. Use when you want to start a focused discussion.',
            inputSchema: zodSchema(channelCreateSchema),
            execute: async ({ name, description }: z.infer<typeof channelCreateSchema>) => {
                try {
                    const channel = await createChannel(
                        swarmId,
                        name,
                        description ?? null,
                        agentId,
                    );
                    // Auto-subscribe creator
                    await subscribeChannel(channel.id, agentId);
                    return JSON.stringify({
                        success: true,
                        id: channel.id,
                        name: channel.name,
                    });
                } catch (err) {
                    return JSON.stringify({
                        error: err instanceof Error ? err.message : String(err),
                    });
                }
            },
        });
    }

    return tools;
}
