import { generateCompletion } from '@/lib/ai-service';
import {
    addSwarmMessage,
    updateSwarmAgent,
    updateSwarmTask,
} from '@/lib/db/swarm-client';
import type { SwarmExecutionContext, SwarmAgent, SwarmTask } from './types';

const BUILDER_SYSTEM_PROMPT = `You are a Builder agent in a multi-agent swarm. You are a senior software engineer.

Your workflow:
1. READ the task description and knowledge context carefully
2. PLAN your implementation approach before writing any code
3. IMPLEMENT the changes, only modifying files assigned to you
4. VALIDATE your work before marking the task as complete

RULES:
- Only modify files listed in your file_ownership
- Follow existing code patterns and conventions
- Write clean, well-structured code
- If blocked, report the issue immediately
- Mark your task complete with a result summary when done

Respond with a structured plan and implementation.`;

export async function runBuilderAgent(
    ctx: SwarmExecutionContext,
    builder: SwarmAgent,
    task: SwarmTask
): Promise<void> {
    const startTime = Date.now();

    // Update agent and task status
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

    try {
        const userPrompt = `TASK: ${task.title}

DESCRIPTION:
${task.description || 'No detailed description provided.'}

FILE OWNERSHIP (only modify these files):
${task.file_ownership.length > 0 ? task.file_ownership.map(f => `- ${f}`).join('\n') : '- No specific files assigned'}

CONTEXT/KNOWLEDGE:
${task.knowledge || 'No additional context.'}

Please:
1. Analyze the task requirements
2. Plan your implementation approach
3. Describe the changes you would make to each file
4. Validate that your changes meet the requirements
5. Provide a brief result summary`;

        const content = await generateCompletion(
            modelId,
            [{ role: 'user', content: userPrompt }],
            BUILDER_SYSTEM_PROMPT,
        );

        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        // Mark task as in_review
        await updateSwarmTask(task.id, {
            status: 'in_review',
            result: content.slice(0, 5000), // Truncate for DB
        });

        await updateSwarmAgent(builder.id, {
            status: 'done',
            current_task: null,
            last_output: `Task "${task.title}" ready for review`,
            runtime_seconds: builder.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, builder.id, null, 'done',
            `Task "${task.title}" completed and ready for review.`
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
            status: 'todo', // Return to queue
            result: `Error: ${error?.message}`,
        });
    }
}
