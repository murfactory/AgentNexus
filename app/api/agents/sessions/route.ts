import { NextRequest, NextResponse } from "next/server";
import { getPool } from "@/shared/lib/db/sql-client";
import sql from "mssql";
import { requireTileAccess } from "@/shared/lib/auth/tile-access";

export async function GET(req: NextRequest) {
    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        // Find user ID from auth ? For now hardcoded or query param
        const userId = req.nextUrl.searchParams.get("userId") || "user-1";
        
        const pool = await getPool();
        const result = await pool.request()
            .input("userId", sql.NVarChar, userId)
            .query("SELECT id, title, currentAgentId, createdAt, updatedAt FROM AgentSessions WHERE userId = @userId ORDER BY updatedAt DESC");

        return NextResponse.json(result.recordset);
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const denied = await requireTileAccess("agents");
        if (denied) return denied;

        const { id, title, userId, agentId } = await req.json();
        
        const pool = await getPool();
        await pool.request()
            .input("id", sql.NVarChar, id)
            .input("userId", sql.NVarChar, userId || "user-1")
            .input("title", sql.NVarChar, title)
            .input("currentAgentId", sql.NVarChar, agentId || "orchestrator")
            .query(`
                INSERT INTO AgentSessions (id, userId, title, currentAgentId)
                VALUES (@id, @userId, @title, @currentAgentId)
            `);
            
        return NextResponse.json({ success: true });
    } catch (e: any) {
        return NextResponse.json({ error: e.message }, { status: 500 });
    }
}
