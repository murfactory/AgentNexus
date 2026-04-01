import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { createAgentGraph } from "@/features/agents/lib/langgraph-engine";
import { SqlCheckpointer } from "@/features/agents/lib/sql-checkpointer";
import { HumanMessage, BaseMessage } from "@langchain/core/messages";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        const { message, agentId, context, sessionId } = await req.json();

        if (!message) return NextResponse.json({ error: "Message is required" }, { status: 400 });
        const finalSessionId = sessionId || `session-${Date.now()}`;
        const currentAgent = agentId || "orchestrator";

        const checkpointer = new SqlCheckpointer();
        const graph = createAgentGraph(checkpointer);

        const config = {
            configurable: {
                thread_id: finalSessionId,
            }
        };

        const output = await graph.invoke(
            {
                messages: [new HumanMessage(message)],
                currentAgent: currentAgent,
                context: { ...context, userId: session.user.email }
            },
            config
        );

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
            error: `Agent error: ${error.message}`
        }, { status: 500 });
    }
}
