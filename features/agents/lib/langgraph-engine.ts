import { StateGraph, END, START } from "@langchain/langgraph";
import { BaseMessage, SystemMessage, AIMessage, ToolMessage } from "@langchain/core/messages";
import { AzureChatOpenAI } from "@langchain/openai";
import { AGENTS, AgentDefinition } from "./agent-definitions";
import { getToolsForAgent, TOOL_REGISTRY } from "@/shared/lib/tools/registry";
import { getCustomAgent } from "@/shared/lib/db/sql-client";
import { MAX_AGENT_ITERATIONS, AZURE_OPENAI_API_VERSION } from '@/shared/config/defaults';
import { resolveTileAiConfig } from '@/shared/lib/ai/tile-ai-config';
import { TileAiDisabledError } from '@/shared/lib/ai/errors';

// --- State Definition ---
export interface AgentState {
    messages: BaseMessage[];
    currentAgent: string;
    context: Record<string, any>;
    iterations: number;
}

// --- Configuration (from central defaults) ---
const MAX_ITERATIONS = MAX_AGENT_ITERATIONS;

// --- Resolve agent definition (static or custom from DB) ---
async function resolveAgent(agentId: string): Promise<AgentDefinition | null> {
    const staticAgent = AGENTS[agentId];
    if (staticAgent) return staticAgent;

    const customAgent = await getCustomAgent(agentId);
    if (!customAgent) return null;

    return {
        id: customAgent.id,
        name: customAgent.name,
        role: customAgent.role || "Custom Agent",
        systemPrompt: customAgent.systemPrompt,
        tools: customAgent.skills,
        canHandoffTo: customAgent.canHandoffTo,
        icon: customAgent.icon
    };
}

// --- Validate that a handoff target exists ---
async function isValidAgent(agentId: string): Promise<boolean> {
    if (AGENTS[agentId]) return true;
    const custom = await getCustomAgent(agentId);
    return custom !== null;
}

// --- Execute tool calls from model response ---
async function executeToolCalls(response: AIMessage, agentDef: AgentDefinition): Promise<ToolMessage[]> {
    const toolCalls = response.tool_calls;
    if (!toolCalls || toolCalls.length === 0) return [];

    const results: ToolMessage[] = [];
    for (const call of toolCalls) {
        const tool = TOOL_REGISTRY[call.name];
        if (!tool) {
            results.push(new ToolMessage({
                content: `Error: Tool '${call.name}' not found.`,
                tool_call_id: call.id!,
            }));
            continue;
        }
        if (!agentDef.tools.includes(call.name)) {
            results.push(new ToolMessage({
                content: `Error: Agent '${agentDef.id}' is not authorized to use tool '${call.name}'.`,
                tool_call_id: call.id!,
            }));
            continue;
        }
        try {
            const result = await tool.invoke(call.args);
            results.push(new ToolMessage({
                content: typeof result === "string" ? result : JSON.stringify(result),
                tool_call_id: call.id!,
            }));
        } catch (e: any) {
            results.push(new ToolMessage({
                content: `Tool error: ${e.message}`,
                tool_call_id: call.id!,
            }));
        }
    }
    return results;
}

// --- Dynamic Agent Node ---
async function dynamicAgentNode(state: AgentState): Promise<Partial<AgentState>> {
    if (state.iterations >= MAX_ITERATIONS) {
        return {
            messages: [new AIMessage("Maximum iteration limit reached. Ending conversation to prevent infinite loops.")],
            iterations: state.iterations
        };
    }

    const agentId = state.currentAgent;
    const agentDef = await resolveAgent(agentId);

    if (!agentDef) {
        return {
            messages: [new AIMessage(`Error: Agent '${agentId}' not found. Returning to Orchestrator.`)],
            currentAgent: "orchestrator",
            iterations: state.iterations + 1
        };
    }

    // Tile-AI: admin can override model, prompt, temperature per agent
    const tileCfg = await resolveTileAiConfig('agents');
    if (!tileCfg.enabled) throw new TileAiDisabledError('agents');
    const effectiveSystemPrompt = tileCfg.systemPrompt ?? agentDef.systemPrompt;

    const tools = getToolsForAgent(agentDef.tools);
    let model = new AzureChatOpenAI({
        azureOpenAIEndpoint: process.env.AZURE_OPENAI_ENDPOINT,
        azureOpenAIApiKey: process.env.AZURE_OPENAI_API_KEY,
        azureOpenAIApiDeploymentName: tileCfg.model,
        azureOpenAIApiVersion: AZURE_OPENAI_API_VERSION,
        temperature: tileCfg.temperature,
    });
    if (tools.length > 0) {
        model = model.bindTools(tools) as any;
    }

    const response = await model.invoke([
        new SystemMessage(effectiveSystemPrompt),
        ...state.messages
    ]);

    const newMessages: BaseMessage[] = [response];

    // Execute tool calls if present
    if (response.tool_calls && response.tool_calls.length > 0) {
        const toolResults = await executeToolCalls(response as AIMessage, agentDef);
        newMessages.push(...toolResults);

        // After tool execution, call model again with tool results for final answer
        const followUp = await model.invoke([
            new SystemMessage(effectiveSystemPrompt),
            ...state.messages,
            ...newMessages
        ]);
        newMessages.push(followUp);
    }

    // Check for handoff in the last message
    let nextAgent = state.currentAgent;
    const lastContent = newMessages[newMessages.length - 1];
    const content = typeof lastContent.content === 'string' ? lastContent.content : "";

    if (content.includes("DELEGATE:")) {
        const match = content.match(/DELEGATE:(\w+)/);
        if (match) {
            const targetAgent = match[1];
            const valid = await isValidAgent(targetAgent);
            if (valid) {
                nextAgent = targetAgent;
            } else {
                newMessages.push(new AIMessage(
                    `Handoff failed: Agent '${targetAgent}' does not exist. Staying with '${agentId}'.`
                ));
            }
        }
    }

    return {
        messages: newMessages,
        currentAgent: nextAgent,
        iterations: state.iterations + 1
    };
}

// --- Factory ---
export function createAgentGraph(checkpointer?: any) {
    const workflow = new StateGraph<AgentState>({
        channels: {
            messages: {
                value: (x: BaseMessage[], y: BaseMessage[]) => x.concat(y),
                default: () => [],
            },
            currentAgent: {
                value: (_x: string, y: string) => y,
                default: () => "orchestrator",
            },
            context: {
                value: (x: any, y: any) => ({ ...x, ...y }),
                default: () => ({}),
            },
            iterations: {
                value: (_x: number, y: number) => y,
                default: () => 0,
            }
        }
    });

    workflow.addNode("agent_dispatcher", dynamicAgentNode);
    workflow.addEdge(START, "agent_dispatcher" as any);

    workflow.addConditionalEdges("agent_dispatcher" as any, (state) => {
        // Safety: stop after MAX_ITERATIONS to prevent infinite loops
        if (state.iterations >= MAX_ITERATIONS) {
            return END;
        }

        const lastMsg = state.messages[state.messages.length - 1];
        const content = typeof lastMsg.content === 'string' ? lastMsg.content : "";

        if (content.includes("DELEGATE:")) {
            return "agent_dispatcher";
        }

        return END;
    });

    return workflow.compile({ checkpointer });
}
