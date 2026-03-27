import { generateCompletion } from '@/lib/ai-service';
import {
    createSwarmTask,
    addSwarmMessage,
    updateSwarmAgent,
    getSwarmTasks,
    getSwarmAgents,
    updateSwarmTask,
} from '@/lib/db/swarm-client';
import type { SwarmExecutionContext, SwarmAgent, SwarmTask } from './types';

const COORDINATOR_SYSTEM_PROMPT = `You are a Coordinator agent in a multi-agent swarm. You are the tech lead.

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

export async function runCoordinatorDecomposition(
    ctx: SwarmExecutionContext,
    coordinator: SwarmAgent,
    scoutIntelligence?: string
): Promise<SwarmTask[]> {
    // Update status
    await updateSwarmAgent(coordinator.id, {
        status: 'running',
        current_task: 'Decomposing mission into parallel-safe tasks',
        last_activity: new Date().toISOString(),
    });

    await addSwarmMessage(ctx.swarmId, coordinator.id, null, 'info',
        `Starting mission decomposition: "${ctx.mission}"`
    );

    const modelId = ctx.settings.modelId || 'gpt-4o';

    const userPrompt = `MISSION: ${ctx.mission}

TEAM COMPOSITION:
- ${ctx.agents.filter(a => a.role === 'builder').length} Builder agents available
- ${ctx.agents.filter(a => a.role === 'reviewer').length} Reviewer agents available

${scoutIntelligence ? `CODEBASE INTELLIGENCE (from Scout):\n${scoutIntelligence}` : ''}

Decompose this mission into parallel-safe tasks. Assign file ownership to prevent conflicts.
Ensure tasks can be distributed across the available builder agents.
Return ONLY the JSON object with the tasks array.`;

    try {
        const content = await generateCompletion(
            modelId,
            [{ role: 'user', content: userPrompt }],
            COORDINATOR_SYSTEM_PROMPT,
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
            // Fallback: create a single task from the mission
            tasksData = [{
                title: 'Complete mission',
                description: ctx.mission,
                file_ownership: [],
                dependencies: [],
                knowledge: '',
            }];
        }

        // Create tasks in DB
        const createdTasks: SwarmTask[] = [];
        for (const taskData of tasksData) {
            const task = await createSwarmTask(ctx.swarmId, taskData.title, {
                description: taskData.description,
                file_ownership: taskData.file_ownership || [],
                dependencies: taskData.dependencies || [],
                knowledge: taskData.knowledge || '',
            });
            createdTasks.push(task);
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
    await updateSwarmAgent(coordinator.id, {
        status: 'running',
        current_task: 'Synthesizing final results',
        last_activity: new Date().toISOString(),
    });

    const tasks = await getSwarmTasks(ctx.swarmId);
    const completedTasks = tasks.filter(t => t.status === 'complete');

    const modelId = ctx.settings.modelId || 'gpt-4o';

    const content = await generateCompletion(
        modelId,
        [{ role: 'user', content: `MISSION: ${ctx.mission}\n\nCOMPLETED TASKS:\n${completedTasks.map(t =>
            `- ${t.title}: ${t.result || 'No result recorded'}`
        ).join('\n')}\n\nProvide a brief summary of what was accomplished and any issues encountered.` }],
        'You are a coordinator summarizing the results of a multi-agent coding swarm. Be concise and structured.',
    );

    await addSwarmMessage(ctx.swarmId, coordinator.id, null, 'done',
        `Swarm complete. ${completedTasks.length}/${tasks.length} tasks finished.`
    );

    await updateSwarmAgent(coordinator.id, {
        status: 'done',
        current_task: null,
        last_output: 'Synthesis complete',
        last_activity: new Date().toISOString(),
    });

    return content;
}
