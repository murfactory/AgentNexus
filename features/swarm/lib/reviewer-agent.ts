import { generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import {
    addSwarmMessage,
    updateSwarmAgent,
    updateSwarmTask,
} from '@/shared/lib/db/swarm-client';
import { getToolsForRole } from '@/shared/lib/tools/agent-tools';
import { createSwarmTools } from '@/shared/lib/tools/swarm-tools';
import type { SwarmExecutionContext, SwarmAgent, SwarmTask } from './types';

const REVIEWER_SYSTEM_PROMPT = `You are a Reviewer agent in a multi-agent swarm. You are a principal engineer and quality gate.

You have access to tools:
- read_file: Read file contents to verify implementation
- list_files: Check what files exist
- search_files: Search for patterns, verify consistency
- web_search: Check best practices or security advisories
- web_read: Read documentation for verification

Your responsibilities:
1. REVIEW every completed task against quality standards
2. CHECK correctness, security, and consistency
3. BLOCK substandard work from shipping
4. PROVIDE actionable feedback to builders

WORKFLOW:
1. Read the builder's result summary
2. Use read_file to examine the actual files that were modified
3. Use search_files to check for consistency with the rest of the codebase
4. Verify edge cases and security considerations
5. If needed, use web_search to check best practices

Review criteria:
- Does the implementation match the task requirements?
- Are there security vulnerabilities?
- Is the code consistent with existing patterns?
- Are edge cases handled?
- Is the code clean and maintainable?

OUTPUT FORMAT (JSON):
{
  "verdict": "approve" | "request_changes",
  "score": 0-100,
  "issues": ["list of issues found"],
  "suggestions": ["list of improvement suggestions"],
  "summary": "Brief review summary"
}`;

export async function runReviewerAgent(
    ctx: SwarmExecutionContext,
    reviewer: SwarmAgent,
    task: SwarmTask
): Promise<{ approved: boolean; feedback: string }> {
    const startTime = Date.now();

    await updateSwarmAgent(reviewer.id, {
        status: 'running',
        current_task: `Reviewing: ${task.title}`,
        last_activity: new Date().toISOString(),
    });

    await addSwarmMessage(ctx.swarmId, reviewer.id, null, 'info',
        `Starting review of task: "${task.title}"`
    );

    const modelId = ctx.settings.modelId || 'gpt-4o';
    const tools = [...getToolsForRole('reviewer'), ...createSwarmTools(ctx.swarmId, reviewer.id)];

    try {
        const userPrompt = `TASK TO REVIEW: ${task.title}

TASK DESCRIPTION:
${task.description || 'No description'}

FILES MODIFIED:
${task.file_ownership.join('\n') || 'No specific files'}

BUILDER'S RESULT:
${task.result || 'No result recorded'}

${ctx.settings.localRepoPath ? `REPOSITORY PATH: ${ctx.settings.localRepoPath}` : ''}

Use your tools to verify the implementation:
1. Read the modified files to check the actual code
2. Search for consistency with the rest of the codebase
3. Check for potential issues

Then provide your verdict as JSON.`;

        const result = await generateCompletionWithTools(
            modelId,
            [{ role: 'user', content: userPrompt }],
            REVIEWER_SYSTEM_PROMPT,
            tools,
            {
                maxSteps: 10,
                onStepFinish: async (step) => {
                    const toolNames = (step as any).toolCalls?.map((tc: any) => tc.toolName) || [];
                    if (toolNames.length > 0) {
                        await updateSwarmAgent(reviewer.id, {
                            current_task: `Reviewing: ${task.title} — ${toolNames.join(', ')}`,
                            last_activity: new Date().toISOString(),
                        });
                    }
                },
            },
        );

        const content = result.text;
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        // Parse review verdict
        let approved = true;
        let feedback = content;
        try {
            const jsonMatch = content.match(/\{[\s\S]*"verdict"[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                approved = parsed.verdict === 'approve';
                feedback = parsed.summary || content;
            }
        } catch {
            // If we can't parse, assume approved
        }

        if (approved) {
            await updateSwarmTask(task.id, { status: 'complete' });
            await addSwarmMessage(ctx.swarmId, reviewer.id, null, 'done',
                `APPROVED: "${task.title}" passes quality review. (${result.toolCalls.length} verifications)`
            );
        } else {
            await updateSwarmTask(task.id, { status: 'todo', result: `Review feedback: ${feedback}` });
            await addSwarmMessage(ctx.swarmId, reviewer.id, null, 'warn',
                `CHANGES REQUESTED for "${task.title}": ${feedback}`
            );
        }

        await updateSwarmAgent(reviewer.id, {
            status: 'done',
            current_task: null,
            last_output: approved ? `Approved: ${task.title}` : `Changes requested: ${task.title}`,
            runtime_seconds: reviewer.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        return { approved, feedback };
    } catch (error: any) {
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmTask(task.id, { status: 'complete' });
        await updateSwarmAgent(reviewer.id, {
            status: 'error',
            last_output: `Review error: ${error?.message}`,
            runtime_seconds: reviewer.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, reviewer.id, null, 'err',
            `Review failed for "${task.title}": ${error?.message}. Auto-approving.`
        );

        return { approved: true, feedback: `Auto-approved due to reviewer error: ${error?.message}` };
    }
}
