import sql from "mssql";
import { getPool } from "./sql-client";
import type { DiagramSession, DiagramMessage, DiagramType } from "@/features/diagram-generator/lib/types";

const ALLOWED_DIAGRAM_TYPES: DiagramType[] = [
    "flowchart",
    "sequence",
    "class",
    "state",
    "er",
    "gantt",
    "pie",
    "journey",
    "mindmap",
    "other",
];

function normalizeType(t: unknown): DiagramType {
    return ALLOWED_DIAGRAM_TYPES.includes(t as DiagramType) ? (t as DiagramType) : "other";
}

function mapSession(row: Record<string, unknown>): DiagramSession {
    return {
        id: String(row.id),
        user_id: Number(row.user_id),
        title: String(row.title),
        diagram_type: normalizeType(row.diagram_type),
        current_code: String(row.current_code ?? ""),
        model: String(row.model ?? "azure-openai"),
        is_public: row.is_public === true || row.is_public === 1 || row.is_public === "1",
        created_at: new Date(row.created_at as string | Date).toISOString(),
        updated_at: new Date(row.updated_at as string | Date).toISOString(),
    };
}

function mapMessage(row: Record<string, unknown>): DiagramMessage {
    return {
        id: String(row.id),
        session_id: String(row.session_id),
        role: (row.role === "assistant" ? "assistant" : "user"),
        content: String(row.content ?? ""),
        mermaid_code: row.mermaid_code == null ? null : String(row.mermaid_code),
        created_at: new Date(row.created_at as string | Date).toISOString(),
    };
}

export async function listSessionsForUser(userId: number, limit = 100): Promise<DiagramSession[]> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("userId", sql.Int, userId)
        .input("lim", sql.Int, limit)
        .query(`
            SELECT TOP (@lim) id, user_id, title, diagram_type, current_code, model, is_public, created_at, updated_at
            FROM DiagramSessions
            WHERE user_id = @userId OR is_public = 1
            ORDER BY CASE WHEN user_id = @userId THEN 0 ELSE 1 END, updated_at DESC
        `);
    return res.recordset.map(mapSession);
}

export async function createSession(
    userId: number,
    title: string,
    model: string
): Promise<DiagramSession> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("userId", sql.Int, userId)
        .input("title", sql.NVarChar, title)
        .input("model", sql.NVarChar, model)
        .query(`
            INSERT INTO DiagramSessions (user_id, title, diagram_type, current_code, model)
            OUTPUT INSERTED.*
            VALUES (@userId, @title, 'other', '', @model)
        `);
    return mapSession(res.recordset[0]);
}

export async function getSessionById(id: string, userId: number): Promise<DiagramSession | null> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT TOP 1 * FROM DiagramSessions
            WHERE id = @id AND (user_id = @userId OR is_public = 1)
        `);
    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function updateSession(
    id: string,
    userId: number,
    patch: {
        title?: string;
        current_code?: string;
        diagram_type?: DiagramType;
        model?: string;
        is_public?: boolean;
    }
): Promise<DiagramSession | null> {
    const pool = await getPool();
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const request = pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId);

    if (patch.title !== undefined) {
        sets.push("title = @title");
        request.input("title", sql.NVarChar, patch.title);
    }
    if (patch.current_code !== undefined) {
        sets.push("current_code = @current_code");
        request.input("current_code", sql.NVarChar, patch.current_code);
    }
    if (patch.diagram_type !== undefined) {
        sets.push("diagram_type = @diagram_type");
        request.input("diagram_type", sql.NVarChar, patch.diagram_type);
    }
    if (patch.model !== undefined) {
        sets.push("model = @model");
        request.input("model", sql.NVarChar, patch.model);
    }
    if (patch.is_public !== undefined) {
        sets.push("is_public = @is_public");
        request.input("is_public", sql.Bit, patch.is_public ? 1 : 0);
    }

    const res = await request.query(`
        UPDATE DiagramSessions
        SET ${sets.join(", ")}
        OUTPUT INSERTED.*
        WHERE id = @id AND user_id = @userId
    `);

    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

export async function deleteSession(id: string, userId: number): Promise<boolean> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`DELETE FROM DiagramSessions WHERE id = @id AND user_id = @userId`);
    return (res.rowsAffected?.[0] ?? 0) > 0;
}

export async function listMessagesForSession(sessionId: string): Promise<DiagramMessage[]> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .query(`
            SELECT id, session_id, role, content, mermaid_code, created_at
            FROM DiagramMessages
            WHERE session_id = @sessionId
            ORDER BY created_at ASC
        `);
    return res.recordset.map(mapMessage);
}

export async function insertMessage(
    sessionId: string,
    role: "user" | "assistant",
    content: string,
    mermaidCode: string | null = null
): Promise<DiagramMessage> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("role", sql.NVarChar, role)
        .input("content", sql.NVarChar, content)
        .input("mermaidCode", sql.NVarChar, mermaidCode)
        .query(`
            INSERT INTO DiagramMessages (session_id, role, content, mermaid_code)
            OUTPUT INSERTED.*
            VALUES (@sessionId, @role, @content, @mermaidCode)
        `);
    return mapMessage(res.recordset[0]);
}
