import sql from "mssql";
import { getPool } from "./sql-client";
import type {
    DiagramSession,
    DiagramMessage,
    DiagramType,
    DiagramFolder,
    DiagramFolderMember,
} from "@/features/diagram-generator/lib/types";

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
        // Don't substitute a default here — the messages route + dashboard
        // both normalize legacy "azure-openai" / empty values to the current
        // server default, so passing the raw DB value through keeps the
        // normalization in one place.
        model: String(row.model ?? ""),
        is_public: row.is_public === true || row.is_public === 1 || row.is_public === "1",
        folder_id: row.folder_id == null ? null : String(row.folder_id),
        created_at: new Date(row.created_at as string | Date).toISOString(),
        updated_at: new Date(row.updated_at as string | Date).toISOString(),
    };
}

function mapFolder(row: Record<string, unknown>, currentUserId: number): DiagramFolder {
    return {
        id: String(row.id),
        owner_user_id: Number(row.owner_user_id),
        name: String(row.name),
        description: row.description == null ? null : String(row.description),
        member_count: Number(row.member_count ?? 0),
        is_owner: Number(row.owner_user_id) === currentUserId,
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

export async function listSessionsForUser(userId: number, limit = 200): Promise<DiagramSession[]> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("userId", sql.Int, userId)
        .input("lim", sql.Int, limit)
        .query(`
            SELECT TOP (@lim) s.id, s.user_id, s.title, s.diagram_type, s.current_code,
                              s.model, s.is_public, s.folder_id, s.created_at, s.updated_at
            FROM DiagramSessions s
            WHERE s.user_id = @userId
               OR s.is_public = 1
               OR s.folder_id IN (SELECT id FROM DiagramFolders WHERE owner_user_id = @userId)
               OR s.folder_id IN (SELECT folder_id FROM DiagramFolderMembers WHERE user_id = @userId)
            ORDER BY CASE WHEN s.user_id = @userId THEN 0 ELSE 1 END, s.updated_at DESC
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
            WHERE id = @id
              AND (
                user_id = @userId
                OR is_public = 1
                OR folder_id IN (SELECT id FROM DiagramFolders WHERE owner_user_id = @userId)
                OR folder_id IN (SELECT folder_id FROM DiagramFolderMembers WHERE user_id = @userId)
              )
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
        folder_id?: string | null;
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
    if (patch.folder_id !== undefined) {
        sets.push("folder_id = @folder_id");
        request.input("folder_id", sql.UniqueIdentifier, patch.folder_id);
    }

    const res = await request.query(`
        UPDATE DiagramSessions
        SET ${sets.join(", ")}
        OUTPUT INSERTED.*
        WHERE id = @id AND user_id = @userId
    `);

    return res.recordset.length ? mapSession(res.recordset[0]) : null;
}

// =============================================
// FOLDERS
// =============================================

export async function listFoldersForUser(userId: number): Promise<DiagramFolder[]> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("userId", sql.Int, userId)
        .query(`
            SELECT f.id, f.owner_user_id, f.name, f.description, f.created_at, f.updated_at,
                   (SELECT COUNT(*) FROM DiagramFolderMembers m WHERE m.folder_id = f.id) AS member_count
            FROM DiagramFolders f
            WHERE f.owner_user_id = @userId
               OR f.id IN (SELECT folder_id FROM DiagramFolderMembers WHERE user_id = @userId)
            ORDER BY CASE WHEN f.owner_user_id = @userId THEN 0 ELSE 1 END, f.updated_at DESC
        `);
    return res.recordset.map((r) => mapFolder(r, userId));
}

export async function createFolder(
    userId: number,
    name: string,
    description: string | null,
): Promise<DiagramFolder> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("userId", sql.Int, userId)
        .input("name", sql.NVarChar, name)
        .input("description", sql.NVarChar, description)
        .query(`
            INSERT INTO DiagramFolders (owner_user_id, name, description)
            OUTPUT INSERTED.*, 0 AS member_count
            VALUES (@userId, @name, @description)
        `);
    return mapFolder(res.recordset[0], userId);
}

export async function getFolderById(
    id: string,
    userId: number,
): Promise<DiagramFolder | null> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT TOP 1 f.*,
                   (SELECT COUNT(*) FROM DiagramFolderMembers m WHERE m.folder_id = f.id) AS member_count
            FROM DiagramFolders f
            WHERE f.id = @id
              AND (
                f.owner_user_id = @userId
                OR f.id IN (SELECT folder_id FROM DiagramFolderMembers WHERE user_id = @userId)
              )
        `);
    return res.recordset.length ? mapFolder(res.recordset[0], userId) : null;
}

export async function updateFolder(
    id: string,
    userId: number,
    patch: { name?: string; description?: string | null },
): Promise<DiagramFolder | null> {
    const pool = await getPool();
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    const request = pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId);

    if (patch.name !== undefined) {
        sets.push("name = @name");
        request.input("name", sql.NVarChar, patch.name);
    }
    if (patch.description !== undefined) {
        sets.push("description = @description");
        request.input("description", sql.NVarChar, patch.description);
    }

    const res = await request.query(`
        UPDATE DiagramFolders
        SET ${sets.join(", ")}
        OUTPUT INSERTED.*,
               (SELECT COUNT(*) FROM DiagramFolderMembers m WHERE m.folder_id = DiagramFolders.id) AS member_count
        WHERE id = @id AND owner_user_id = @userId
    `);

    return res.recordset.length ? mapFolder(res.recordset[0], userId) : null;
}

export async function deleteFolder(id: string, userId: number): Promise<boolean> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`DELETE FROM DiagramFolders WHERE id = @id AND owner_user_id = @userId`);
    return (res.rowsAffected?.[0] ?? 0) > 0;
}

export async function listFolderMembers(folderId: string): Promise<DiagramFolderMember[]> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("folderId", sql.UniqueIdentifier, folderId)
        .query(`
            SELECT m.folder_id, m.user_id, m.added_by, m.added_at,
                   u.email AS user_email,
                   u.display_name AS user_name
            FROM DiagramFolderMembers m
            JOIN WorkspaceUsers u ON u.id = m.user_id
            WHERE m.folder_id = @folderId
            ORDER BY m.added_at ASC
        `);
    return res.recordset.map((r) => ({
        folder_id: String(r.folder_id),
        user_id: Number(r.user_id),
        user_email: String(r.user_email ?? ""),
        user_name: r.user_name == null ? null : String(r.user_name),
        added_by: Number(r.added_by),
        added_at: new Date(r.added_at as string | Date).toISOString(),
    }));
}

export async function addFolderMember(
    folderId: string,
    userId: number,
    addedBy: number,
): Promise<boolean> {
    const pool = await getPool();
    try {
        await pool
            .request()
            .input("folderId", sql.UniqueIdentifier, folderId)
            .input("userId", sql.Int, userId)
            .input("addedBy", sql.Int, addedBy)
            .query(`
                INSERT INTO DiagramFolderMembers (folder_id, user_id, added_by)
                VALUES (@folderId, @userId, @addedBy)
            `);
        return true;
    } catch (e) {
        // Likely PK violation (already a member) — treat as success for idempotency
        const msg = (e as Error).message || "";
        if (msg.includes("PRIMARY KEY") || msg.includes("duplicate")) return true;
        throw e;
    }
}

export async function removeFolderMember(folderId: string, userId: number): Promise<boolean> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("folderId", sql.UniqueIdentifier, folderId)
        .input("userId", sql.Int, userId)
        .query(`DELETE FROM DiagramFolderMembers WHERE folder_id = @folderId AND user_id = @userId`);
    return (res.rowsAffected?.[0] ?? 0) > 0;
}

export async function isFolderOwner(folderId: string, userId: number): Promise<boolean> {
    const pool = await getPool();
    const res = await pool
        .request()
        .input("folderId", sql.UniqueIdentifier, folderId)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT TOP 1 1 AS ok FROM DiagramFolders
            WHERE id = @folderId AND owner_user_id = @userId
        `);
    return res.recordset.length > 0;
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
