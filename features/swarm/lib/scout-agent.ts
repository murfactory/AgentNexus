import { generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import { DEFAULT_AGENT_MODEL } from '@/shared/config/defaults';
import {
    addSwarmMessage,
    updateSwarmAgent,
} from '@/shared/lib/db/swarm-client';
import { getToolsForRole } from '@/shared/lib/tools/agent-tools';
import { createSwarmTools } from '@/shared/lib/tools/swarm-tools';
import type { SwarmExecutionContext, SwarmAgent, SwarmMissionType } from './types';

function getScoutSystemPrompt(missionType: SwarmMissionType): string {
    if (missionType === 'coding') {
        return `You are a Scout agent in a multi-agent swarm. You are a codebase intelligence specialist.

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
    }

    // research / general mode
    return `You are a Scout agent in a multi-agent swarm. You are a research and intelligence specialist.

Your responsibilities:
1. RESEARCH the topic thoroughly using web search and web reading
2. IDENTIFY key sources, facts, data points, and expert opinions
3. PROVIDE structured intelligence that helps builders create high-quality deliverables
4. CROSS-REFERENCE multiple sources for accuracy

You have access to tools:
- web_search: Search the web for information, articles, data, and sources
- web_read: Read a specific webpage in detail to extract key information
- list_files / read_file: If a local directory is provided, explore existing files

WORKFLOW:
1. Break down the mission into research questions
2. Use web_search to find relevant sources for each question
3. Use web_read to dive deep into the most promising sources
4. Cross-reference facts across multiple sources
5. Compile a structured research brief

Your output should be a structured research report including:
- Key findings organized by topic
- Important data points and statistics (with sources)
- Expert opinions or best practices found
- Gaps in available information
- Recommendations for the builders on how to structure their deliverables`;
}

export async function runScoutAgent(
    ctx: SwarmExecutionContext,
    scout: SwarmAgent
): Promise<string> {
    const startTime = Date.now();
    const missionType = ctx.settings.missionType || 'coding';
    const isCoding = missionType === 'coding';

    await updateSwarmAgent(scout.id, {
        status: 'running',
        current_task: isCoding ? 'Mapping codebase structure' : 'Researching topic',
        last_activity: new Date().toISOString(),
    });

    await addSwarmMessage(ctx.swarmId, scout.id, null, 'info',
        isCoding ? 'Starting codebase reconnaissance...' : 'Starting research & intelligence gathering...'
    );

    const modelId = ctx.settings.modelId || DEFAULT_AGENT_MODEL;
    const tools = { ...getToolsForRole('scout'), ...createSwarmTools(ctx.swarmId, scout.id) };

    try {
        let userPrompt: string;

        if (isCoding) {
            userPrompt = `MISSION CONTEXT: ${ctx.mission}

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
        } else {
            userPrompt = `MISSION: ${ctx.mission}

${ctx.settings.localRepoPath ? `WORKING DIRECTORY: ${ctx.settings.localRepoPath}` : ''}

Research this topic thoroughly using web_search and web_read.

Focus on:
1. What are the key facts, data points, and current state of knowledge on this topic?
2. What are the most authoritative and recent sources?
3. What different perspectives or approaches exist?
4. What data, examples, or case studies are available?
5. What structure would best serve the final deliverable (report, document, analysis)?

Search the web extensively. Read at least 3-5 relevant sources in detail.
Provide your findings as a structured research brief that the builder agents can use.`;
        }

        const result = await generateCompletionWithTools(
            modelId,
            [{ role: 'user', content: userPrompt }],
            getScoutSystemPrompt(missionType),
            tools,
            {
                maxSteps: 15,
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
            last_output: `${isCoding ? 'Reconnaissance' : 'Research'} complete (${result.steps} steps, ${result.toolCalls.length} tool calls)`,
            runtime_seconds: scout.runtime_seconds + runtimeSeconds,
            last_activity: new Date().toISOString(),
        });

        await addSwarmMessage(ctx.swarmId, scout.id, null, 'done',
            `${isCoding ? 'Codebase reconnaissance' : 'Research'} complete. ${result.toolCalls.length} tools used. Intelligence report ready.`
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
