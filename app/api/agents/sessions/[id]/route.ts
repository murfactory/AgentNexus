import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";
import sql from "mssql";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        const { id } = await params;
        const pool = await getPool();
        
        // Get Session
        const sessionResult = await pool.request()
            .input("id", sql.NVarChar, id)
            .query("SELECT * FROM AgentSessions WHERE id = @id");
            
        const session = sessionResult.recordset[0];
        if (!session) return NextResponse.json({ error: "Not found" }, { status: 404 });

        // Get Messages (if we persist them separately in AgentMessages or extract from state)
        // Option A: Extract from LangGraph State (Checkpointer)
        // Option B: Query AgentMessages table if we decided to double-write or if Checkpointer writes there.
        // Our SQLClient implementation creates AgentMessages but our Checkpointer currently only writes `state` to AgentSessions.
        // Wait, `SqlCheckpointer` implementation only updated `AgentSessions`. 
        // It did NOT write to AgentMessages table individually.
        // However, `langgraph` state contains messages.
        // If the frontend needs easy access, we should probably return the messages from the state JSON.
        
        let messages = [];
        if (session.state) {
            try {
                const stateObj = JSON.parse(session.state);
                // LangGraph state structure usually: { channel_values: { messages: [...] } } or similar depending on version
                // Our agent state defined: checkpointer saves the `checkpoint`. 
                // checkpoint.channel_values['messages']
                if (stateObj.channel_values && stateObj.channel_values.messages) {
                    messages = stateObj.channel_values.messages;
                }
            } catch (e) {
                console.warn("Failed to parse state for messages", e);
            }
        }
        
        return NextResponse.json({ ...session, messages });

    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        const { id } = await params;
        const pool = await getPool();
        await pool.request()
            .input("id", sql.NVarChar, id)
            .query("DELETE FROM AgentSessions WHERE id = @id");
            
        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
