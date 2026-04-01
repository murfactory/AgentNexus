import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { getPool } from "@/shared/lib/db/sql-client";
import sql from "mssql";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        const { id } = await params;
        const pool = await getPool();

        const sessionResult = await pool.request()
            .input("id", sql.NVarChar, id)
            .input("userId", sql.NVarChar, session.user.email)
            .query("SELECT * FROM AgentSessions WHERE id = @id AND userId = @userId");

        const agentSession = sessionResult.recordset[0];
        if (!agentSession) return NextResponse.json({ error: "Not found" }, { status: 404 });

        let messages = [];
        if (agentSession.state) {
            try {
                const stateObj = JSON.parse(agentSession.state);
                if (stateObj.channel_values && stateObj.channel_values.messages) {
                    messages = stateObj.channel_values.messages;
                }
            } catch (e) {
                console.warn("Failed to parse state for messages", e);
            }
        }

        return NextResponse.json({ ...agentSession, messages });

    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const session = await auth();
    if (!session?.user?.email) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        const { id } = await params;
        const pool = await getPool();

        const result = await pool.request()
            .input("id", sql.NVarChar, id)
            .input("userId", sql.NVarChar, session.user.email)
            .query("DELETE FROM AgentSessions WHERE id = @id AND userId = @userId");

        if (result.rowsAffected[0] === 0) {
            return NextResponse.json({ error: "Not found" }, { status: 404 });
        }

        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
