import { generateCompletion } from '@/lib/ai-service';
import {
    addSwarmMessage,
    updateSwarmAgent,
} from '@/lib/db/swarm-client';
import type { SwarmExecutionContext, SwarmAgent } from './types';

const SCOUT_SYSTEM_PROMPT = `You are a Scout agent in a multi-agent swarm. You are a codebase intelligence specialist.

Your responsibilities:
1. MAP the codebase structure before builders start
2. IDENTIFY key files, patterns, conventions, and risks
3. PROVIDE structured intelligence that helps builders work faster
4. ANSWER real-time codebase questions from other agents

Your output should be a structured codebase report including:
- Project structure overview
- Key architectural patterns
- Important files and their roles
- Naming conventions
- Potential risks or gotchas
- Relevant existing code that builders should reference`;

export async function runScoutAgent(
    ctx: SwarmExecutionContext,
    scout: SwarmAgent
): Promise<string> {
    const startTime = Date.now();

    await updateSwarmAgent(scout.id, {
        status: 'running',
        current_task: 'Mapping codebase structure',
        last_activity: new Date().toISOString(),
    });

    await addSwarmMessage(ctx.swarmId, scout.id, null, 'info',
        'Starting codebase reconnaissance...'
    );

    const modelId = ctx.settings.modelId || 'gpt-4o';

    try {
        const userPrompt = `MISSION CONTEXT: ${ctx.mission}

${ctx.settings.repoUrl ? `REPOSITORY: ${ctx.settings.repoUrl}` : ''}
${ctx.settings.localRepoPath ? `LOCAL PATH: ${ctx.settings.localRepoPath}` : ''}
${ctx.settings.baseBranch ? `BASE BRANCH: ${ctx.settings.baseBranch}` : ''}

Based on the mission, provide a codebase intelligence report that will help builder agents work efficiently.
Focus on:
1. What existing code/patterns are relevant to this mission
2. What files will likely need modification
3. What conventions should be followed
4. What risks or conflicts might arise
5. Suggested task boundaries for file ownership

Provide your analysis as a structured report.`;

        const content = await generateCompletion(
            modelId,
            [{ role: 'user', content: userPrompt }],
            SCOUT_SYSTEM_PROMPT,
        );

        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(scout.id, {
            status: 'done',
            current_task: null,
            last_output: 'Codebase mapping complete',
            runtime_seconds: scout.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, scout.id, null, 'done',
            'Codebase reconnaissance complete. Intelligence report ready for coordinator.'
        );

        return content;
    } catch (error: any) {
        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(scout.id, {
            status: 'error',
            last_output: `Error: ${error?.message}`,
            runtime_seconds: scout.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, scout.id, null, 'err',
            `Scout failed: ${error?.message}`
        );

        return ''; // Continue without scout intelligence
    }
}
