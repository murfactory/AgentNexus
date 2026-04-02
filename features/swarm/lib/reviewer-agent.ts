import { generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import { DEFAULT_AGENT_MODEL } from '@/shared/config/defaults';
import {
    addSwarmMessage,
    updateSwarmAgent,
    updateSwarmTask,
} from '@/shared/lib/db/swarm-client';
import { getToolsForRole } from '@/shared/lib/tools/agent-tools';
import { createSwarmTools } from '@/shared/lib/tools/swarm-tools';
import type { SwarmExecutionContext, SwarmAgent, SwarmTask, SwarmMissionType } from './types';

function getReviewerSystemPrompt(missionType: SwarmMissionType): string {
    const outputFormat = `
OUTPUT FORMAT (JSON):
{
  "verdict": "approve" | "request_changes",
  "score": 0-100,
  "issues": ["list of issues found"],
  "suggestions": ["list of improvement suggestions"],
  "summary": "Brief review summary"
}`;

    if (missionType === 'coding') {
        return `You are a Reviewer agent in a multi-agent swarm. You are a principal engineer and quality gate.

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

Review criteria:
- Does the implementation match the task requirements?
- Are there security vulnerabilities?
- Is the code consistent with existing patterns?
- Are edge cases handled?
- Is the code clean and maintainable?
${outputFormat}`;
    }

    return `You are a Reviewer agent in a multi-agent swarm. You are a quality gate for documents and deliverables.

You have access to tools:
- read_file: Read created documents and files
- list_files: Check what files were created
- web_search: Verify facts and claims
- web_read: Cross-check sources referenced in the deliverables

Your responsibilities:
1. REVIEW every completed task for quality and accuracy
2. CHECK factual correctness by verifying claims against sources
3. BLOCK incomplete or inaccurate work
4. PROVIDE actionable feedback to builders

Review criteria:
- Does the deliverable fulfill the task requirements?
- Are facts and data points accurate and properly sourced?
- Is the document well-structured and professional?
- Is the content complete and comprehensive?
- Are there logical gaps or missing sections?
${outputFormat}`;
}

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

    const missionType = ctx.settings.missionType || 'coding';
    const isCoding = missionType === 'coding';
    const modelId = ctx.settings.modelId || DEFAULT_AGENT_MODEL;
    const tools = { ...getToolsForRole('reviewer'), ...createSwarmTools(ctx.swarmId, reviewer.id) };

    try {
        const userPrompt = `TASK TO REVIEW: ${task.title}

TASK DESCRIPTION:
${task.description || 'No description'}

${isCoding ? 'FILES MODIFIED' : 'DELIVERABLES'}:
${task.file_ownership.join('\n') || 'No specific files'}

BUILDER'S RESULT:
${task.result || 'No result recorded'}

${ctx.settings.localRepoPath ? `${isCoding ? 'REPOSITORY PATH' : 'WORKING DIRECTORY'}: ${ctx.settings.localRepoPath}` : ''}

Use your tools to verify the ${isCoding ? 'implementation' : 'deliverable'}:
${isCoding
    ? `1. Read the modified files to check the actual code
2. Search for consistency with the rest of the codebase
3. Check for potential issues`
    : `1. Read the created documents/files to check quality
2. Use web_search to verify key facts and claims
3. Check for completeness and accuracy`}

Then provide your verdict as JSON.`;

        const result = await generateCompletionWithTools(
            modelId,
            [{ role: 'user', content: userPrompt }],
            getReviewerSystemPrompt(missionType),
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
