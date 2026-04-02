import { StateGraph, END, START } from "@langchain/langgraph";
import { AGENTS, AgentDefinition } from "@/features/agents/lib/agent-definitions";
import { TOOL_REGISTRY } from "@/shared/lib/tools/registry";
import { AgentState } from "@/features/agents/lib/langgraph-engine";
import { SystemMessage, AIMessage, BaseMessage } from "@langchain/core/messages";
import { ChatOpenAI } from "@langchain/openai";
import { getToolsForAgent } from "@/shared/lib/tools/registry";
import { DEFAULT_AGENT_MODEL, TEMPERATURE_AGENT } from '@/shared/config/defaults';

// Types for React Flow Data
interface WorkflowNode {
    id: string;
    type: string;
    data: any;
}

interface WorkflowEdge {
    id: string;
    source: string;
    target: string;
}

interface WorkflowGraph {
    nodes: WorkflowNode[];
    edges: WorkflowEdge[];
}

/**
 * Compiles a visual workflow (React Flow API) into a runnable LangGraph
 */
export async function compileGraph(workflowData: WorkflowGraph) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const workflow = new StateGraph<AgentState>({
        channels: {
            messages: {
                value: (x: BaseMessage[], y: BaseMessage[]) => x.concat(y),
                default: () => [],
            },
            currentAgent: {
                value: (x: string, y: string) => y,
                default: () => "system",
            },
            context: {
                 value: (x: any, y: any) => ({ ...x, ...y }),
                 default: () => ({}),
            },
            iterations: {
                value: (x: number, y: number) => y,
                default: () => 0,
            },
        } as any
    });

    const nodes = workflowData.nodes;
    const edges = workflowData.edges;

    // 1. Add Nodes
    for (const node of nodes) {
        if (node.type === 'agent') {
            // Create a node function for this agent
            // We use a closure to capture the specific configuration (system prompt, etc.)
            workflow.addNode(node.id, async (state: AgentState) => {
                const systemPrompt = node.data.systemPrompt || "You are a helpful assistant.";
                // We could also mix in static agent definitions if 'role' matches a known agent
                
                const model = new ChatOpenAI({
                    model: node.data.model || DEFAULT_AGENT_MODEL,
                    temperature: node.data.temperature ?? TEMPERATURE_AGENT
                });
                // TODO: proper tool binding if configured in visual editor
                
                const response = await model.invoke([
                    new SystemMessage(systemPrompt),
                    ...state.messages
                ]);
                
                return {
                    messages: [response],
                    currentAgent: node.id
                };
            });
        }
        else if (node.type === 'trigger') {
            // Trigger nodes are usually entry points or external event handlers
             workflow.addNode(node.id, async (state) => {
                 return { currentAgent: node.id };
             });
        }
        // TODO: Action nodes (API calls, etc.)
    }

    // 2. Add Edges
    // Find Start Node (usually a Trigger or explicit Start)
    // For now, assume simple flow or Start -> First Node
    // Simplification: If there's a node connected to nothing as source? 
    // Or we rely on a specific 'start' node in the UI.
    // Let's assume the first node in array is start for MVP or find a 'trigger' node.
    let entryNodeId = nodes.find(n => n.type === 'trigger')?.id || nodes[0]?.id;
    
    if (entryNodeId) {
        workflow.addEdge(START as any, entryNodeId as any);
    }

    // Add regular edges
    for (const edge of edges) {
        workflow.addEdge(edge.source as any, edge.target as any);
    }

    return workflow.compile();
}
