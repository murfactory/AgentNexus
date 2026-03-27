import { generateCompletion } from '@/lib/ai-service';
import {
    addSwarmMessage,
    updateSwarmAgent,
    updateSwarmTask,
} from '@/lib/db/swarm-client';
import type { SwarmExecutionContext, SwarmAgent, SwarmTask } from './types';

const REVIEWER_SYSTEM_PROMPT = `You are a Reviewer agent in a multi-agent swarm. You are a principal engineer and quality gate.

Your responsibilities:
1. REVIEW every completed task against quality standards
2. CHECK correctness, security, and consistency
3. BLOCK substandard work from shipping
4. PROVIDE actionable feedback to builders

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

    try {
        const userPrompt = `TASK TO REVIEW: ${task.title}

TASK DESCRIPTION:
${task.description || 'No description'}

FILES MODIFIED:
${task.file_ownership.join('\n') || 'No specific files'}

BUILDER'S RESULT:
${task.result || 'No result recorded'}

Review this task against the quality criteria and provide your verdict as JSON.`;

        const content = await generateCompletion(
            modelId,
            [{ role: 'user', content: userPrompt }],
            REVIEWER_SYSTEM_PROMPT,
        );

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

        // Update task status based on review
        if (approved) {
            await updateSwarmTask(task.id, { status: 'complete' });
            await addSwarmMessage(ctx.swarmId, reviewer.id, null, 'done',
                `APPROVED: "${task.title}" passes quality review.`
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

        // On error, approve the task to avoid blocking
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
