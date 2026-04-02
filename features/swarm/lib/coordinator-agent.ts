import { generateCompletion, generateCompletionWithTools } from '@/shared/lib/ai/ai-service';
import { DEFAULT_AGENT_MODEL } from '@/shared/config/defaults';
import {
    createSwarmTask,
    addSwarmMessage,
    updateSwarmAgent,
    updateSwarmTask,
    getSwarmTasks,
} from '@/shared/lib/db/swarm-client';
import { getToolsForRole } from '@/shared/lib/tools/agent-tools';
import type { SwarmExecutionContext, SwarmAgent, SwarmTask, SwarmMissionType } from './types';

function getDecompositionPrompt(missionType: SwarmMissionType): string {
    if (missionType === 'coding') {
        return `You are a Coordinator agent in a multi-agent swarm. You are the tech lead.

Your responsibilities:
1. DECOMPOSE the mission into discrete, parallel-safe tasks
2. ASSIGN file ownership so no two agents modify the same file
3. SEQUENCE tasks that have dependencies
4. MONITOR progress and unblock stuck agents
5. SYNTHESIZE results when all tasks are complete

RULES:
- Every task MUST have exclusive file ownership - no two concurrent tasks touch the same file
- Tasks with shared dependencies must be sequenced (use dependencies array)
- Each task should be small enough for one builder agent to complete
- Provide clear, actionable descriptions for each task
- Include knowledge context that builders will need

OUTPUT FORMAT for task decomposition (JSON):
{
  "tasks": [
    {
      "title": "Short task title",
      "description": "Detailed implementation instructions",
      "file_ownership": ["path/to/file1.ts", "path/to/file2.ts"],
      "dependencies": [],
      "knowledge": "Relevant context, patterns to follow, constraints"
    }
  ]
}`;
    }

    // research / general mode
    return `You are a Coordinator agent in a multi-agent swarm. You are the project lead.

Your responsibilities:
1. DECOMPOSE the mission into discrete, parallel-safe tasks
2. ASSIGN clear deliverables to each task (documents, reports, analyses, data files)
3. SEQUENCE tasks that depend on each other's output
4. Ensure the team covers all aspects of the mission

RULES:
- Each task should produce a clear deliverable (PDF report, markdown doc, analysis, etc.)
- Tasks that can be done independently should have no dependencies
- Tasks that build on each other should be sequenced (use dependencies array with task indices)
- Each task should be small enough for one builder agent to complete
- Provide detailed descriptions including what format the output should be
- Include knowledge context from the scout's research

OUTPUT FORMAT for task decomposition (JSON):
{
  "tasks": [
    {
      "title": "Short task title",
      "description": "What to create/research/analyze. Include desired output format (PDF, Markdown, etc.)",
      "file_ownership": ["output-filename.pdf"],
      "dependencies": [],
      "knowledge": "Relevant research findings, sources to reference, key data points"
    }
  ]
}`;
}

export async function runCoordinatorDecomposition(
    ctx: SwarmExecutionContext,
    coordinator: SwarmAgent,
    scoutIntelligence?: string
): Promise<SwarmTask[]> {
    const missionType = ctx.settings.missionType || 'coding';
    const isCoding = missionType === 'coding';

    await updateSwarmAgent(coordinator.id, {
        status: 'running',
        current_task: 'Decomposing mission into tasks',
        last_activity: new Date().toISOString(),
    });

    await addSwarmMessage(ctx.swarmId, coordinator.id, null, 'info',
        `Starting mission decomposition: "${ctx.mission}"`
    );

    const modelId = ctx.settings.modelId || DEFAULT_AGENT_MODEL;

    const intelligenceLabel = isCoding ? 'CODEBASE INTELLIGENCE' : 'RESEARCH INTELLIGENCE';
    const userPrompt = `MISSION: ${ctx.mission}

TEAM COMPOSITION:
- ${ctx.agents.filter(a => a.role === 'builder').length} Builder agents available
- ${ctx.agents.filter(a => a.role === 'reviewer').length} Reviewer agents available

${scoutIntelligence ? `${intelligenceLabel} (from Scout):\n${scoutIntelligence}` : ''}

Decompose this mission into ${isCoding ? 'parallel-safe coding' : 'parallel'} tasks.
${isCoding ? 'Assign file ownership to prevent conflicts.' : 'Assign clear deliverables to each task.'}
Ensure tasks can be distributed across the available builder agents.
Return ONLY the JSON object with the tasks array.`;

    try {
        const content = await generateCompletion(
            modelId,
            [{ role: 'user', content: userPrompt }],
            getDecompositionPrompt(missionType),
        );

        // Parse tasks from response
        let tasksData: any[] = [];
        try {
            const jsonMatch = content.match(/\{[\s\S]*"tasks"[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                tasksData = parsed.tasks || [];
            }
        } catch {
            tasksData = [{
                title: 'Complete mission',
                description: ctx.mission,
                file_ownership: [],
                dependencies: [],
                knowledge: '',
            }];
        }

        // Create tasks in DB – two passes to resolve dependencies.
        const createdTasks: SwarmTask[] = [];
        for (const taskData of tasksData) {
            const task = await createSwarmTask(ctx.swarmId, taskData.title, {
                description: taskData.description,
                file_ownership: taskData.file_ownership || [],
                dependencies: [], // filled in second pass
                knowledge: taskData.knowledge || '',
            });
            createdTasks.push(task);
        }

        // Second pass: resolve dependency references → actual DB IDs
        for (let i = 0; i < tasksData.length; i++) {
            const rawDeps: (string | number)[] = tasksData[i].dependencies || [];
            if (rawDeps.length === 0) continue;

            const resolvedIds: string[] = [];
            for (const dep of rawDeps) {
                if (typeof dep === 'number' && dep >= 0 && dep < createdTasks.length) {
                    resolvedIds.push(createdTasks[dep].id);
                } else if (typeof dep === 'string') {
                    const match = createdTasks.find(
                        t => t.title.toLowerCase() === dep.toLowerCase()
                    );
                    if (match && match.id !== createdTasks[i].id) {
                        resolvedIds.push(match.id);
                    } else if (createdTasks.some(t => t.id === dep)) {
                        resolvedIds.push(dep);
                    }
                }
            }

            if (resolvedIds.length > 0) {
                await updateSwarmTask(createdTasks[i].id, { dependencies: resolvedIds });
                createdTasks[i] = { ...createdTasks[i], dependencies: resolvedIds };
            }
        }

        await addSwarmMessage(ctx.swarmId, coordinator.id, null, 'done',
            `Mission decomposed into ${createdTasks.length} tasks. Ready for builder assignment.`
        );

        await updateSwarmAgent(coordinator.id, {
            status: 'running',
            current_task: `Monitoring ${createdTasks.length} tasks`,
            last_output: `Created ${createdTasks.length} tasks`,
            last_activity: new Date().toISOString(),
        });

        return createdTasks;
    } catch (error: any) {
        await addSwarmMessage(ctx.swarmId, coordinator.id, null, 'err',
            `Decomposition failed: ${error?.message}`
        );
        await updateSwarmAgent(coordinator.id, { status: 'error', last_output: error?.message });
        throw error;
    }
}

export async function runCoordinatorSynthesis(
    ctx: SwarmExecutionContext,
    coordinator: SwarmAgent
): Promise<string> {
    const missionType = ctx.settings.missionType || 'coding';

    await updateSwarmAgent(coordinator.id, {
        status: 'running',
        current_task: 'Synthesizing final results',
        last_activity: new Date().toISOString(),
    });

    const tasks = await getSwarmTasks(ctx.swarmId);
    const completedTasks = tasks.filter(t => t.status === 'complete');

    const modelId = ctx.settings.modelId || DEFAULT_AGENT_MODEL;
    const tools = getToolsForRole('coordinator');

    const systemPrompt = missionType === 'coding'
        ? `You are a coordinator synthesizing the results of a multi-agent coding swarm.
Be concise and structured. You can use tools to:
- generate_pdf: Create a professional PDF summary report
- generate_markdown: Save a markdown document
- web_search / web_read: If you need to verify anything

If the mission warrants a formal report, create a PDF. Otherwise, provide a text summary.`
        : `You are a coordinator synthesizing the results of a multi-agent research/document swarm.
Be comprehensive and well-structured. You can use tools to:
- generate_pdf: Create a professional PDF summary report combining all findings
- generate_markdown: Save a markdown document
- web_search / web_read: If you need to verify or supplement anything

ALWAYS create a final PDF report that consolidates the team's work into one polished deliverable.
Include an executive summary, key findings from each task, and conclusions.`;

    const result = await generateCompletionWithTools(
        modelId,
        [{ role: 'user', content: `MISSION: ${ctx.mission}

COMPLETED TASKS:
${completedTasks.map(t =>
    `- ${t.title}: ${t.result || 'No result recorded'}`
).join('\n')}

TOTAL TASKS: ${tasks.length} (${completedTasks.length} completed, ${tasks.filter(t => t.status !== 'complete').length} incomplete)

Provide a comprehensive summary of what was accomplished. Create a final PDF report consolidating all results.` }],
        systemPrompt,
        tools,
        { maxSteps: 8 },
    );

    await addSwarmMessage(ctx.swarmId, coordinator.id, null, 'done',
        `Swarm complete. ${completedTasks.length}/${tasks.length} tasks finished.`
    );

    await updateSwarmAgent(coordinator.id, {
        status: 'done',
        current_task: null,
        last_output: `Synthesis complete (${result.toolCalls.length} tools used)`,
        last_activity: new Date().toISOString(),
    });

    return result.text;
}
