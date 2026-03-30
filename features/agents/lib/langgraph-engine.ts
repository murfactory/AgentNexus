import { StateGraph, END, START } from "@langchain/langgraph";
import { BaseMessage, SystemMessage, AIMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import { AGENTS, AgentDefinition } from "./agent-definitions";
import { getToolsForAgent } from "@/shared/lib/tools/registry";
import { getCustomAgent } from "@/shared/lib/db/sql-client";

// --- State Definition ---
export interface AgentState {
    messages: BaseMessage[];
    currentAgent: string; // ID of the currently active agent
    context: Record<string, any>; // Shared context (project info, etc.)
}

// --- Configuration ---
const MODEL_NAME = "gpt-4o"; // Or use process.env

// --- Helper: Dynamic Agent Node (for Custom Agents) ---
async function dynamicAgentNode(state: AgentState): Promise<Partial<AgentState>> {
    const agentId = state.currentAgent;
    
    // Try to find in Static AGENTS first
    let agentDef: AgentDefinition | undefined = AGENTS[agentId];
    
    // If not static, look up in DB (Custom Agent)
    if (!agentDef) {
        const customAgent = await getCustomAgent(agentId);
        if (customAgent) {
            // Convert CustomAgent to AgentDefinition-like structure
            agentDef = {
                id: customAgent.id,
                name: customAgent.name,
                role: customAgent.role || "Custom Agent",
                systemPrompt: customAgent.systemPrompt,
                tools: customAgent.skills, // Map skills to tool IDs
                canHandoffTo: customAgent.canHandoffTo,
                icon: customAgent.icon
            };
        }
    }

    if (!agentDef) {
        // Fallback or Error
        return {
            messages: [new AIMessage(`Error: Agent '${agentId}' not found. Returning to Orchestrator.`)],
            currentAgent: "orchestrator"
        };
    }

    // Create the runnable for this execution
    // Note: In a heavily optimized system we might cache these runnables
    const tools = getToolsForAgent(agentDef.tools);
    let model = new ChatOpenAI({ model: MODEL_NAME, temperature: 0.7 });
    if (tools.length > 0) {
         model = model.bindTools(tools) as any;
    }

    const response = await model.invoke([new SystemMessage(agentDef.systemPrompt), ...state.messages]);
    
    // Check for Handoff (DELEGATE:target_agent) in the response text
    // The model might invoke a tool OR return text.
    // If text contains "DELEGATE:", we switch agent.
    
    let nextAgent = state.currentAgent;
    const content = typeof response.content === 'string' ? response.content : "";
    
    if (content.includes("DELEGATE:")) {
        const match = content.match(/DELEGATE:(\w+)/);
        if (match) {
            const targetAgent = match[1];
            // Validate availability?
            nextAgent = targetAgent;
            // Optionally clean up the message to remove internal delegate command?
            // response.content = content.replace(/DELEGATE:\w+/, "").trim();
        }
    }

    return {
        messages: [response],
        currentAgent: nextAgent
    };
}


// --- Factory ---
export function createAgentGraph(checkpointer?: any) {
    // Since we need to support any number of agents and custom agents, 
    // a single "Dispatch" node that acts as the active agent is easiest.
    
    const workflow = new StateGraph<AgentState>({
        channels: {
            messages: {
                value: (x: BaseMessage[], y: BaseMessage[]) => x.concat(y),
                default: () => [],
            },
            currentAgent: {
                value: (x: string, y: string) => y,
                default: () => "orchestrator",
            },
            context: {
                value: (x: any, y: any) => ({ ...x, ...y }),
                default: () => ({}),
            }
        }
    });

    // The single node that handles "Whatever Agent is Current"
    workflow.addNode("agent_dispatcher", dynamicAgentNode);
    
    // Set entry point
    workflow.addEdge(START, "agent_dispatcher" as any);
    
    // Check for Handoff Loop or End
    workflow.addConditionalEdges("agent_dispatcher" as any, (state) => {
        const lastMsg = state.messages[state.messages.length - 1] as AIMessage;
        
        if (typeof lastMsg.content === 'string' && lastMsg.content.includes("DELEGATE:")) {
             return "agent_dispatcher"; // Loop back with new currentAgent
        }
        
        return END;
    });

    return workflow.compile({ checkpointer });
}
