import sql from "mssql";
import { getPool } from "./sql-client";

export interface DesignerSession {
    id: string;
    user_id: number;
    title: string;
    model: string;
    created_at: string;
    updated_at: string;
}

export interface DesignerMessage {
    id: string;
    session_id: string;
    role: "user" | "assistant";
    content: string;
    parsed_test_cases: string | null;
    created_at: string;
}

function mapSession(row: Record<string, unknown>): DesignerSession {
    return {
        id: String(row.id),
        user_id: Number(row.user_id),
        title: String(row.title),
        model: String(row.model ?? ""),
        created_at: new Date(row.created_at as string | Date).toISOString(),
        updated_at: new Date(row.updated_at as string | Date).toISOString(),
    };
}

function mapMessage(row: Record<string, unknown>): DesignerMessage {
    return {
        id: String(row.id),
        session_id: String(row.session_id),
        role: row.role === "assistant" ? "assistant" : "user",
        content: String(row.content ?? ""),
        parsed_test_cases: row.parsed_test_cases == null ? null : String(row.parsed_test_cases),
        created_at: new Date(row.created_at as string | Date).toISOString(),
    };
}

export async function listDesignerSessions(userId: number, limit = 200): Promise<DesignerSession[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("userId", sql.Int, userId)
        .input("lim", sql.Int, limit)
        .query(`SELECT TOP (@lim) * FROM DevOpsTestDesignerSessions WHERE user_id = @userId ORDER BY updated_at DESC`);
    return res.recordset.map(mapSession);
}

export async function createDesignerSession(userId: number, title: string, model: string): Promise<DesignerSession> {
    const pool = await getPool();
    const res = await pool.request()
        .input("userId", sql.Int, userId)
        .input("title", sql.NVarChar, title)
        .input("model", sql.NVarChar, model)
        .query(`INSERT INTO DevOpsTestDesignerSessions (user_id, title, model)
                OUTPUT INSERTED.* VALUES (@userId, @title, @model)`);
    return mapSession(res.recordset[0]);
}

export async function getDesignerSession(id: string, userId: number): Promise<DesignerSession | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`SELECT TOP 1 * FROM DevOpsTestDesignerSessions WHERE id = @id AND user_id = @userId`);
    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function updateDesignerSession(
    id: string,
    userId: number,
    patch: { title?: string; model?: string },
): Promise<DesignerSession | null> {
    const pool = await getPool();
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const request = pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId);
    if (patch.title !== undefined) { sets.push("title = @title"); request.input("title", sql.NVarChar, patch.title); }
    if (patch.model !== undefined) { sets.push("model = @model"); request.input("model", sql.NVarChar, patch.model); }
    const res = await request.query(`UPDATE DevOpsTestDesignerSessions SET ${sets.join(", ")}
                                     OUTPUT INSERTED.* WHERE id = @id AND user_id = @userId`);
    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function deleteDesignerSession(id: string, userId: number): Promise<boolean> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`DELETE FROM DevOpsTestDesignerSessions WHERE id = @id AND user_id = @userId`);
    return (res.rowsAffected?.[0] ?? 0) > 0;
}

export async function listDesignerMessages(sessionId: string): Promise<DesignerMessage[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .query(`SELECT * FROM DevOpsTestDesignerMessages WHERE session_id = @sessionId ORDER BY created_at ASC`);
    return res.recordset.map(mapMessage);
}

export async function insertDesignerMessage(
    sessionId: string,
    role: "user" | "assistant",
    content: string,
    parsedTestCases: string | null = null,
): Promise<DesignerMessage> {
    const pool = await getPool();
    const res = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("role", sql.NVarChar, role)
        .input("content", sql.NVarChar, content)
        .input("parsedTestCases", sql.NVarChar, parsedTestCases)
        .query(`INSERT INTO DevOpsTestDesignerMessages (session_id, role, content, parsed_test_cases)
                OUTPUT INSERTED.* VALUES (@sessionId, @role, @content, @parsedTestCases)`);
    return mapMessage(res.recordset[0]);
}
