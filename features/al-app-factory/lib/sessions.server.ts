// features/al-app-factory/lib/sessions.server.ts
import "server-only";
import sql from "mssql";
import { getPool } from "@/shared/lib/db/sql-client";
import type { ProposalBlueprint } from "@/features/al-app-factory/types/blueprint";
import type {
    SessionRow,
    MessageRow,
    SessionSummary,
    PatchInput,
} from "./session-types";

export type { SessionRow, MessageRow, SessionSummary, PatchInput } from "./session-types";

function parseJson<T>(s: string | null): T | null {
    if (!s) return null;
    try { return JSON.parse(s) as T; } catch { return null; }
}

function toIso(d: Date | string | null): string {
    if (!d) return "";
    return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function mapSession(row: any): SessionRow {
    return {
        id: row.id,
        user_id: row.user_id,
        title: row.title,
        mode: row.mode,
        target_repo: parseJson(row.target_repo),
        blueprint: parseJson(row.blueprint),
        base_blueprint: parseJson(row.base_blueprint),
        is_shared: Boolean(row.is_shared),
        last_build: parseJson(row.last_build),
        created_at: toIso(row.created_at),
        updated_at: toIso(row.updated_at),
        archived_at: row.archived_at ? toIso(row.archived_at) : null,
    };
}

export async function listSessions(userId: number, scope: "mine" | "team"): Promise<SessionSummary[]> {
    const pool = await getPool();
    const request = pool.request().input("userId", sql.Int, userId);
    const query = scope === "mine"
        ? `SELECT s.id, s.title, s.mode, s.is_shared, s.updated_at, u.email AS owner_email
             FROM AlFactorySessions s
             LEFT JOIN WorkspaceUsers u ON u.id = s.user_id
            WHERE s.user_id = @userId AND s.archived_at IS NULL
            ORDER BY s.updated_at DESC`
        : `SELECT s.id, s.title, s.mode, s.is_shared, s.updated_at, u.email AS owner_email
             FROM AlFactorySessions s
             LEFT JOIN WorkspaceUsers u ON u.id = s.user_id
            WHERE s.is_shared = 1 AND s.user_id <> @userId AND s.archived_at IS NULL
            ORDER BY s.updated_at DESC`;
    const result = await request.query(query);
    return result.recordset.map(r => ({
        id: r.id,
        title: r.title,
        mode: r.mode,
        is_shared: Boolean(r.is_shared),
        updated_at: toIso(r.updated_at),
        owner_email: r.owner_email ?? null,
    }));
}

export async function createSession(userId: number, input: {
    mode: "new" | "extend";
    target_repo?: { owner: string; repo: string };
    base_blueprint?: ProposalBlueprint;
}): Promise<string> {
    const initialTitle = input.mode === "new"
        ? "Neue App"
        : `Erweiterung: ${input.target_repo?.repo ?? "Unknown"}`;
    const pool = await getPool();
    const result = await pool.request()
        .input("userId", sql.Int, userId)
        .input("title", sql.NVarChar(500), initialTitle)
        .input("mode", sql.NVarChar(16), input.mode)
        .input("targetRepo", sql.NVarChar(sql.MAX), input.target_repo ? JSON.stringify(input.target_repo) : null)
        .input("blueprint", sql.NVarChar(sql.MAX), input.base_blueprint ? JSON.stringify(input.base_blueprint) : null)
        .input("baseBlueprint", sql.NVarChar(sql.MAX), input.base_blueprint ? JSON.stringify(input.base_blueprint) : null)
        .query(`
            INSERT INTO AlFactorySessions (user_id, title, mode, target_repo, blueprint, base_blueprint)
            OUTPUT INSERTED.id
            VALUES (@userId, @title, @mode, @targetRepo, @blueprint, @baseBlueprint)
        `);
    return result.recordset[0].id;
}

export async function getSession(userId: number, sessionId: string): Promise<SessionRow | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT * FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    const row = result.recordset[0];
    if (!row) return null;
    const session = mapSession(row);
    const isOwner = session.user_id === userId;
    const isAccessible = isOwner || session.is_shared;
    if (!isAccessible) return null;
    return session;
}

export async function getMessages(sessionId: string, limit = 200): Promise<MessageRow[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("limit", sql.Int, limit)
        .query(`
            SELECT TOP (@limit) id, session_id, role, content, metadata, created_at
              FROM AlFactoryMessages
             WHERE session_id = @sessionId
             ORDER BY created_at ASC
        `);
    return result.recordset.map(r => ({
        id: r.id,
        session_id: r.session_id,
        role: r.role,
        content: r.content,
        metadata: parseJson(r.metadata),
        created_at: toIso(r.created_at),
    }));
}

export async function patchSession(userId: number, sessionId: string, patch: PatchInput): Promise<SessionRow | null> {
    const pool = await getPool();
    const owner = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT user_id FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    if (!owner.recordset[0]) return null;
    if (owner.recordset[0].user_id !== userId) throw new Error("FORBIDDEN");

    const req = pool.request().input("id", sql.UniqueIdentifier, sessionId);
    const sets: string[] = ["updated_at = GETUTCDATE()"];
    if (patch.title !== undefined) {
        req.input("title", sql.NVarChar(500), patch.title);
        sets.push("title = @title");
    }
    if (patch.blueprint !== undefined) {
        req.input("blueprint", sql.NVarChar(sql.MAX), JSON.stringify(patch.blueprint));
        sets.push("blueprint = @blueprint");
    }
    if (patch.is_shared !== undefined) {
        req.input("isShared", sql.Bit, patch.is_shared ? 1 : 0);
        sets.push("is_shared = @isShared");
    }
    if (patch.last_build !== undefined) {
        req.input("lastBuild", sql.NVarChar(sql.MAX), JSON.stringify(patch.last_build));
        sets.push("last_build = @lastBuild");
    }
    await req.query(`UPDATE AlFactorySessions SET ${sets.join(", ")} WHERE id = @id`);
    return getSession(userId, sessionId);
}

export async function appendMessage(userId: number, sessionId: string, role: MessageRow["role"], content: string, metadata?: Record<string, unknown>): Promise<string> {
    const pool = await getPool();
    const owner = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT user_id FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    if (!owner.recordset[0]) throw new Error("NOT_FOUND");
    if (owner.recordset[0].user_id !== userId) throw new Error("FORBIDDEN");

    const result = await pool.request()
        .input("sessionId", sql.UniqueIdentifier, sessionId)
        .input("role", sql.NVarChar(20), role)
        .input("content", sql.NVarChar(sql.MAX), content)
        .input("metadata", sql.NVarChar(sql.MAX), metadata ? JSON.stringify(metadata) : null)
        .query(`
            INSERT INTO AlFactoryMessages (session_id, role, content, metadata)
            OUTPUT INSERTED.id
            VALUES (@sessionId, @role, @content, @metadata)
        `);
    await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`UPDATE AlFactorySessions SET updated_at = GETUTCDATE() WHERE id = @id`);
    return result.recordset[0].id;
}

export async function archiveSession(userId: number, sessionId: string): Promise<boolean> {
    const pool = await getPool();
    const owner = await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`SELECT user_id FROM AlFactorySessions WHERE id = @id AND archived_at IS NULL`);
    if (!owner.recordset[0]) return false;
    if (owner.recordset[0].user_id !== userId) throw new Error("FORBIDDEN");

    await pool.request()
        .input("id", sql.UniqueIdentifier, sessionId)
        .query(`UPDATE AlFactorySessions SET archived_at = GETUTCDATE() WHERE id = @id`);
    return true;
}
