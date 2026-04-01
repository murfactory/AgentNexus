import { generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import {
    addSwarmMessage,
    updateSwarmAgent,
    updateSwarmTask,
} from '@/shared/lib/db/swarm-client';
import { getToolsForRole } from '@/shared/lib/tools/agent-tools';
import { createSwarmTools } from '@/shared/lib/tools/swarm-tools';
import type { SwarmExecutionContext, SwarmAgent, SwarmTask } from './types';

const BUILDER_SYSTEM_PROMPT = `You are a Builder agent in a multi-agent swarm. You are a senior software engineer.

You have access to powerful tools:
- read_file: Read existing file contents
- write_file: Create or overwrite files
- list_files: Browse directory structure
- search_files: Search for code patterns (like grep)
- web_search: Search the web for documentation, APIs, or examples
- web_read: Read a webpage in detail
- generate_pdf: Create a professional PDF report from Markdown
- generate_markdown: Save a Markdown document

Swarm coordination tools:
- swarm_claim_file: ALWAYS call this before modifying a file to verify ownership
- swarm_post_message: Communicate with coordinator or other agents when blocked or done
- swarm_read_messages: Check for messages from coordinator or reviewer
- swarm_update_status: Update your status (running/blocked/done)

WORKFLOW:
1. READ the task description and knowledge context carefully
2. Use read_file and list_files to understand existing code
3. PLAN your implementation approach
4. Before modifying any file, call swarm_claim_file to verify ownership
5. Use write_file to create or modify files (ONLY files you own)
6. Use web_search if you need external references or documentation
7. VALIDATE your work by re-reading files you modified
8. If the task requires a document/report, use generate_pdf or generate_markdown

RULES:
- ALWAYS verify file ownership with swarm_claim_file before writing
- Only modify files listed in your file_ownership
- Follow existing code patterns and conventions
- Write clean, well-structured code
- If blocked, use swarm_post_message to report the issue to the coordinator
- Always validate your changes before marking complete
- When creating documents, use generate_pdf for formal reports`;

export async function runBuilderAgent(
    ctx: SwarmExecutionContext,
    builder: SwarmAgent,
    task: SwarmTask
): Promise<void> {
    const startTime = Date.now();

    await Promise.all([
        updateSwarmAgent(builder.id, {
            status: 'running',
            current_task: task.title,
            assigned_files: task.file_ownership,
            last_activity: new Date().toISOString(),
        }),
        updateSwarmTask(task.id, { status: 'in_progress', agent_id: builder.id }),
    ]);

    await addSwarmMessage(ctx.swarmId, builder.id, null, 'info',
        `Starting task: ${task.title}`
    );

    const modelId = ctx.settings.modelId || 'gpt-4o';
    const tools = [...getToolsForRole('builder'), ...createSwarmTools(ctx.swarmId, builder.id)];

    try {
        const userPrompt = `TASK: ${task.title}

DESCRIPTION:
${task.description || 'No detailed description provided.'}

FILE OWNERSHIP (only modify these files):
${task.file_ownership.length > 0 ? task.file_ownership.map(f => `- ${f}`).join('\n') : '- No specific files assigned (use your judgment)'}

CONTEXT/KNOWLEDGE:
${task.knowledge || 'No additional context.'}

${ctx.settings.localRepoPath ? `REPOSITORY PATH: ${ctx.settings.localRepoPath}` : ''}

Please:
1. Use your tools to analyze the task requirements and existing code
2. Plan your implementation approach
3. Implement the changes using write_file for each file
4. Validate your changes by reading the files back
5. Provide a brief result summary`;

        const result = await generateCompletionWithTools(
            modelId,
            [{ role: 'user', content: userPrompt }],
            BUILDER_SYSTEM_PROMPT,
            tools,
            {
                maxSteps: 15,
                onStepFinish: async (step) => {
                    const toolNames = (step as any).toolCalls?.map((tc: any) => tc.toolName) || [];
                    if (toolNames.length > 0) {
                        await updateSwarmAgent(builder.id, {
                            current_task: `${task.title} — ${toolNames.join(', ')}`,
                            last_activity: new Date().toISOString(),
                        });
                        await addSwarmMessage(ctx.swarmId, builder.id, null, 'info',
                            `Using tools: ${toolNames.join(', ')}`
                        );
                    }
                },
            },
        );

        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmTask(task.id, {
            status: 'in_review',
            result: result.text.slice(0, 5000),
        });

        await updateSwarmAgent(builder.id, {
            status: 'done',
            current_task: null,
            last_output: `Task "${task.title}" done (${result.steps} steps, ${result.toolCalls.length} tools)`,
            runtime_seconds: builder.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, builder.id, null, 'done',
            `Task "${task.title}" completed. ${result.toolCalls.length} tool calls made. Ready for review.`
        );
    } catch (error: any) {
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(builder.id, {
            status: 'error',
            last_output: `Error: ${error?.message}`,
            runtime_seconds: builder.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, builder.id, null, 'err',
            `Failed on task "${task.title}": ${error?.message}`
        );

        await updateSwarmTask(task.id, {
            status: 'todo',
            result: `Error: ${error?.message}`,
        });
    }
}
