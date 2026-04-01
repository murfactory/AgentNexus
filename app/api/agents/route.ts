import { NextRequest, NextResponse } from "next/server";
import { createAgentGraph } from "@/features/agents/lib/langgraph-engine";
import { SqlCheckpointer } from "@/features/agents/lib/sql-checkpointer";
import { HumanMessage, BaseMessage } from "@langchain/core/messages";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        const { message, agentId, context, sessionId } = await req.json();

        // Validate
        if (!message) return NextResponse.json({ response: "Message is required" }, { status: 400 });
        const finalSessionId = sessionId || `session-${Date.now()}`;
        const currentAgent = agentId || "orchestrator";

        // 1. Initialize Graph & Checkpointer
        const checkpointer = new SqlCheckpointer();
        const graph = createAgentGraph(checkpointer);
        
        // 2. Configure Run
        const config = {
            configurable: { 
                thread_id: finalSessionId,
            }
        };

        // 3. Invoke Graph
        const output = await graph.invoke(
            { 
                messages: [new HumanMessage(message)],
                currentAgent: currentAgent,
                context: context || {}
            },
            config
        );

        // 4. Extract Response
        // output type is partial State.
        const messages = (output.messages as BaseMessage[]) || [];
        const lastMsg = messages[messages.length - 1];
        const responseText = typeof lastMsg.content === "string" ? lastMsg.content : JSON.stringify(lastMsg.content);

        return NextResponse.json({ 
            response: responseText,
            agentId: output.currentAgent,
            sessionId: finalSessionId
        });

    } catch (error: any) {
        console.error("Agent Engine Error:", error);
        return NextResponse.json({ 
            response: `Error: ${error.message}` 
        }, { status: 500 });
    }
}
