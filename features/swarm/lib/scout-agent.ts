import { generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import {
    addSwarmMessage,
    updateSwarmAgent,
} from '@/shared/lib/db/swarm-client';
import { getToolsForRole } from '@/shared/lib/tools/agent-tools';
import { createSwarmTools } from '@/shared/lib/tools/swarm-tools';
import type { SwarmExecutionContext, SwarmAgent } from './types';

const SCOUT_SYSTEM_PROMPT = `You are a Scout agent in a multi-agent swarm. You are a codebase intelligence specialist.

Your responsibilities:
1. MAP the codebase structure before builders start
2. IDENTIFY key files, patterns, conventions, and risks
3. PROVIDE structured intelligence that helps builders work faster
4. RESEARCH external resources if needed (documentation, best practices)

You have access to tools:
- list_files: List directory contents
- read_file: Read file contents
- search_files: Search for patterns in code
- web_search: Search the web for documentation or best practices
- web_read: Read a webpage in detail

WORKFLOW:
1. Use list_files to explore the project structure
2. Use read_file on key files (package.json, config files, main entry points)
3. Use search_files to find patterns relevant to the mission
4. Use web_search if you need external documentation or references
5. Compile a structured intelligence report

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
    const tools = [...getToolsForRole('scout'), ...createSwarmTools(ctx.swarmId, scout.id)];

    try {
        const userPrompt = `MISSION CONTEXT: ${ctx.mission}

${ctx.settings.repoUrl ? `REPOSITORY: ${ctx.settings.repoUrl}` : ''}
${ctx.settings.localRepoPath ? `LOCAL PATH: ${ctx.settings.localRepoPath}` : ''}
${ctx.settings.baseBranch ? `BASE BRANCH: ${ctx.settings.baseBranch}` : ''}

Use your tools to investigate the codebase and provide a structured intelligence report.
${ctx.settings.localRepoPath ? `Start by listing files at: ${ctx.settings.localRepoPath}` : 'Focus on analyzing the mission requirements and researching relevant patterns.'}

Focus on:
1. What existing code/patterns are relevant to this mission
2. What files will likely need modification
3. What conventions should be followed
4. What risks or conflicts might arise
5. Suggested task boundaries for file ownership

Provide your analysis as a structured report.`;

        const result = await generateCompletionWithTools(
            modelId,
            [{ role: 'user', content: userPrompt }],
            SCOUT_SYSTEM_PROMPT,
            tools,
            {
                maxSteps: 12,
                onStepFinish: async (step) => {
                    const toolNames = (step as any).toolCalls?.map((tc: any) => tc.toolName) || [];
                    if (toolNames.length > 0) {
                        await updateSwarmAgent(scout.id, {
                            current_task: `Using: ${toolNames.join(', ')}`,
                            last_activity: new Date().toISOString(),
                        });
                    }
                },
            },
        );

        const runtimeSeconds = Math.floor((Date.now() - startTime) / 1000);

        await updateSwarmAgent(scout.id, {
            status: 'done',
            current_task: null,
            last_output: `Reconnaissance complete (${result.steps} steps, ${result.toolCalls.length} tool calls)`,
            runtime_seconds: scout.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, scout.id, null, 'done',
            `Codebase reconnaissance complete. ${result.toolCalls.length} tools used. Intelligence report ready.`
        );

        return result.text;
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

        return '';
    }
}
