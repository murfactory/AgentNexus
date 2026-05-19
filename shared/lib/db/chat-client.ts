// shared/lib/db/chat-client.ts
//
// DB client for the Chat-Tile. All user-scoped queries enforce ownership via
// `WHERE user_id = @userId`; admin-registry tables are global and gated at
// the route level (`role === "admin"`).
//
// Pattern matches diagram-generator-client.ts (no RLS context — chat tables
// do not have RLS policies; ownership is enforced in WHERE clauses).

import sql from "mssql";
import { getPool } from "./sql-client";

// =============================================================================
// TYPES
// =============================================================================

export type ChatRole = "user" | "assistant" | "tool";
export type ChatSourceType = "customer" | "repo" | "file";
export type ChatTransport = "streamable-http" | "sse" | "stdio";
export type ChatAuthType = "bearer" | "api-key" | "none";
export type ChatRepoSource = "github" | "devops";
export type ChatRepoKind = "customer-app" | "bc-extension";

export interface ChatThread {
    id: string;
    user_id: number;
    title: string | null;
    model: string;
    created_at: string;
    updated_at: string;
    last_message_at: string | null;
}

export interface ChatMessage {
    id: string;
    thread_id: string;
    role: ChatRole;
    content: unknown; // parsed JSON
    created_at: string;
}

export interface ChatSource {
    id: string;
    thread_id: string;
    source_type: ChatSourceType;
    source_ref: string;
    label: string;
    added_at: string;
}

export interface ChatAttachment {
    id: string;
    thread_id: string;
    user_id: number;
    blob_url: string;
    mime: string;
    size_bytes: number;
    original_filename: string;
    extracted_text: string | null;
    created_at: string;
}

export interface ChatExternalMcpServer {
    id: string;
    key: string;
    name: string;
    transport: ChatTransport;
    url: string;
    auth_type: ChatAuthType;
    auth_secret_ref: string | null;
    is_enabled: boolean;
    created_at?: string;
    updated_at?: string;
}

export interface ChatKnownRepo {
    id: string;
    key: string;
    name: string;
    source: ChatRepoSource;
    owner: string;
    repo_name: string;
    default_branch: string;
    kind: ChatRepoKind;
    is_enabled: boolean;
    created_at?: string;
    updated_at?: string;
}

// =============================================================================
// MAPPERS
// =============================================================================

function mapThread(row: any): ChatThread {
    return {
        id: String(row.id),
        user_id: Number(row.user_id),
        title: row.title == null ? null : String(row.title),
        model: String(row.model),
        created_at: new Date(row.created_at).toISOString(),
        updated_at: new Date(row.updated_at).toISOString(),
        last_message_at: row.last_message_at ? new Date(row.last_message_at).toISOString() : null,
    };
}

function safeJsonParse(s: string): unknown {
    if (!s) return null;
    try { return JSON.parse(s); } catch { return s; }
}

function mapMessage(row: any): ChatMessage {
    return {
        id: String(row.id),
        thread_id: String(row.thread_id),
        role: row.role as ChatRole,
        content: typeof row.content === "string" ? safeJsonParse(row.content) : row.content,
        created_at: new Date(row.created_at).toISOString(),
    };
}

function mapSource(row: any): ChatSource {
    return {
        id: String(row.id),
        thread_id: String(row.thread_id),
        source_type: row.source_type as ChatSourceType,
        source_ref: String(row.source_ref),
        label: String(row.label),
        added_at: new Date(row.added_at).toISOString(),
    };
}

function mapAttachment(row: any): ChatAttachment {
    return {
        id: String(row.id),
        thread_id: String(row.thread_id),
        user_id: Number(row.user_id),
        blob_url: String(row.blob_url),
        mime: String(row.mime),
        size_bytes: Number(row.size_bytes),
        original_filename: String(row.original_filename),
        extracted_text: row.extracted_text == null ? null : String(row.extracted_text),
        created_at: new Date(row.created_at).toISOString(),
    };
}

function mapMcpServer(row: any): ChatExternalMcpServer {
    return {
        id: String(row.id),
        key: String(row.key),
        name: String(row.name),
        transport: row.transport as ChatTransport,
        url: String(row.url),
        auth_type: row.auth_type as ChatAuthType,
        auth_secret_ref: row.auth_secret_ref == null ? null : String(row.auth_secret_ref),
        is_enabled: !!row.is_enabled,
        created_at: row.created_at ? new Date(row.created_at).toISOString() : undefined,
        updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
    };
}

function mapRepo(row: any): ChatKnownRepo {
    return {
        id: String(row.id),
        key: String(row.key),
        name: String(row.name),
        source: row.source as ChatRepoSource,
        owner: String(row.owner),
        repo_name: String(row.repo_name),
        default_branch: String(row.default_branch),
        kind: row.kind as ChatRepoKind,
        is_enabled: !!row.is_enabled,
        created_at: row.created_at ? new Date(row.created_at).toISOString() : undefined,
        updated_at: row.updated_at ? new Date(row.updated_at).toISOString() : undefined,
    };
}

// =============================================================================
// THREADS
// =============================================================================

export async function listThreads(userId: number, limit = 200): Promise<ChatThread[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("userId", sql.Int, userId)
        .input("lim", sql.Int, limit)
        .query(`
            SELECT TOP (@lim) id, user_id, title, model, created_at, updated_at, last_message_at
            FROM ChatThreads
            WHERE user_id = @userId
            ORDER BY COALESCE(last_message_at, created_at) DESC
        `);
    return res.recordset.map(mapThread);
}

export async function getThread(userId: number, id: string): Promise<ChatThread | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT TOP 1 id, user_id, title, model, created_at, updated_at, last_message_at
            FROM ChatThreads
            WHERE id = @id AND user_id = @userId
        `);
    return res.recordset[0] ? mapThread(res.recordset[0]) : null;
}

export async function createThread(
    userId: number,
    model: string,
    title: string | null = null,
): Promise<ChatThread> {
    const pool = await getPool();
    const res = await pool.request()
        .input("userId", sql.Int, userId)
        .input("title", sql.NVarChar, title)
        .input("model", sql.NVarChar, model)
        .query(`
            INSERT INTO ChatThreads (user_id, title, model)
            OUTPUT INSERTED.*
            VALUES (@userId, @title, @model)
        `);
    return mapThread(res.recordset[0]);
}

export async function updateThread(
    userId: number,
    id: string,
    patch: { title?: string | null; model?: string },
): Promise<void> {
    const setters: string[] = ["updated_at = SYSUTCDATETIME()"];
    const pool = await getPool();
    const req = pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId);
    if (patch.title !== undefined) {
        setters.push("title = @title");
        req.input("title", sql.NVarChar, patch.title);
    }
    if (patch.model !== undefined) {
        setters.push("model = @model");
        req.input("model", sql.NVarChar, patch.model);
    }
    await req.query(`
        UPDATE ChatThreads SET ${setters.join(", ")}
        WHERE id = @id AND user_id = @userId
    `);
}

export async function deleteThread(userId: number, id: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .input("userId", sql.Int, userId)
        .query("DELETE FROM ChatThreads WHERE id = @id AND user_id = @userId");
}

export async function touchThread(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`UPDATE ChatThreads SET last_message_at = SYSUTCDATETIME(), updated_at = SYSUTCDATETIME() WHERE id = @id`);
}

// =============================================================================
// MESSAGES
// =============================================================================

export async function listMessages(userId: number, threadId: string): Promise<ChatMessage[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("threadId", sql.UniqueIdentifier, threadId)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT m.id, m.thread_id, m.role, m.content, m.created_at
            FROM ChatMessages m
            INNER JOIN ChatThreads t ON t.id = m.thread_id
            WHERE m.thread_id = @threadId AND t.user_id = @userId
            ORDER BY m.created_at ASC
        `);
    return res.recordset.map(mapMessage);
}

export async function appendMessage(
    threadId: string,
    role: ChatRole,
    content: unknown,
): Promise<ChatMessage> {
    const pool = await getPool();
    const res = await pool.request()
        .input("threadId", sql.UniqueIdentifier, threadId)
        .input("role", sql.NVarChar, role)
        .input("content", sql.NVarChar, JSON.stringify(content))
        .query(`
            INSERT INTO ChatMessages (thread_id, role, content)
            OUTPUT INSERTED.*
            VALUES (@threadId, @role, @content)
        `);
    return mapMessage(res.recordset[0]);
}

// =============================================================================
// SOURCES
// =============================================================================

export async function listSources(userId: number, threadId: string): Promise<ChatSource[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("threadId", sql.UniqueIdentifier, threadId)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT s.id, s.thread_id, s.source_type, s.source_ref, s.label, s.added_at
            FROM ChatThreadSources s
            INNER JOIN ChatThreads t ON t.id = s.thread_id
            WHERE s.thread_id = @threadId AND t.user_id = @userId
            ORDER BY s.added_at ASC
        `);
    return res.recordset.map(mapSource);
}

export async function addSource(
    userId: number,
    threadId: string,
    source_type: ChatSourceType,
    source_ref: string,
    label: string,
): Promise<ChatSource | null> {
    // Verify ownership of the thread first
    const owner = await getThread(userId, threadId);
    if (!owner) return null;
    const pool = await getPool();
    try {
        const res = await pool.request()
            .input("threadId", sql.UniqueIdentifier, threadId)
            .input("type", sql.NVarChar, source_type)
            .input("ref", sql.NVarChar, source_ref)
            .input("label", sql.NVarChar, label)
            .query(`
                INSERT INTO ChatThreadSources (thread_id, source_type, source_ref, label)
                OUTPUT INSERTED.*
                VALUES (@threadId, @type, @ref, @label)
            `);
        return mapSource(res.recordset[0]);
    } catch (e: any) {
        // unique-constraint violation — source already attached, silently return existing
        if (e?.number === 2627 || e?.number === 2601) {
            const existing = await pool.request()
                .input("threadId", sql.UniqueIdentifier, threadId)
                .input("type", sql.NVarChar, source_type)
                .input("ref", sql.NVarChar, source_ref)
                .query(`
                    SELECT TOP 1 * FROM ChatThreadSources
                    WHERE thread_id = @threadId AND source_type = @type AND source_ref = @ref
                `);
            return existing.recordset[0] ? mapSource(existing.recordset[0]) : null;
        }
        throw e;
    }
}

export async function removeSource(
    userId: number,
    threadId: string,
    sourceId: string,
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("sourceId", sql.UniqueIdentifier, sourceId)
        .input("threadId", sql.UniqueIdentifier, threadId)
        .input("userId", sql.Int, userId)
        .query(`
            DELETE s FROM ChatThreadSources s
            INNER JOIN ChatThreads t ON t.id = s.thread_id
            WHERE s.id = @sourceId AND s.thread_id = @threadId AND t.user_id = @userId
        `);
}

// =============================================================================
// ATTACHMENTS
// =============================================================================

export async function createAttachment(
    userId: number,
    threadId: string,
    data: {
        blob_url: string;
        mime: string;
        size_bytes: number;
        original_filename: string;
        extracted_text: string | null;
    },
): Promise<ChatAttachment | null> {
    const owner = await getThread(userId, threadId);
    if (!owner) return null;
    const pool = await getPool();
    const res = await pool.request()
        .input("threadId", sql.UniqueIdentifier, threadId)
        .input("userId", sql.Int, userId)
        .input("blobUrl", sql.NVarChar, data.blob_url)
        .input("mime", sql.NVarChar, data.mime)
        .input("sizeBytes", sql.BigInt, data.size_bytes)
        .input("filename", sql.NVarChar, data.original_filename)
        .input("extracted", sql.NVarChar(sql.MAX), data.extracted_text)
        .query(`
            INSERT INTO ChatAttachments (thread_id, user_id, blob_url, mime, size_bytes, original_filename, extracted_text)
            OUTPUT INSERTED.*
            VALUES (@threadId, @userId, @blobUrl, @mime, @sizeBytes, @filename, @extracted)
        `);
    return mapAttachment(res.recordset[0]);
}

export async function getAttachment(userId: number, attachmentId: string): Promise<ChatAttachment | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, attachmentId)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT TOP 1 a.* FROM ChatAttachments a
            WHERE a.id = @id AND a.user_id = @userId
        `);
    return res.recordset[0] ? mapAttachment(res.recordset[0]) : null;
}

// =============================================================================
// PER-THREAD EXTERNAL MCP TOGGLES
// =============================================================================

export async function listThreadMcpServers(userId: number, threadId: string): Promise<ChatExternalMcpServer[]> {
    const pool = await getPool();
    const res = await pool.request()
        .input("threadId", sql.UniqueIdentifier, threadId)
        .input("userId", sql.Int, userId)
        .query(`
            SELECT m.id, m.[key], m.name, m.transport, m.url, m.auth_type, m.auth_secret_ref, m.is_enabled
            FROM ChatThreadMcpServers tm
            INNER JOIN ChatExternalMcpServers m ON m.id = tm.mcp_server_id
            INNER JOIN ChatThreads t ON t.id = tm.thread_id
            WHERE tm.thread_id = @threadId AND t.user_id = @userId AND m.is_enabled = 1
            ORDER BY m.name
        `);
    return res.recordset.map(mapMcpServer);
}

export async function addThreadMcpServer(userId: number, threadId: string, mcpServerId: string): Promise<void> {
    const owner = await getThread(userId, threadId);
    if (!owner) return;
    const pool = await getPool();
    try {
        await pool.request()
            .input("threadId", sql.UniqueIdentifier, threadId)
            .input("serverId", sql.UniqueIdentifier, mcpServerId)
            .query(`INSERT INTO ChatThreadMcpServers (thread_id, mcp_server_id) VALUES (@threadId, @serverId)`);
    } catch (e: any) {
        if (e?.number === 2627 || e?.number === 2601) return; // already added
        throw e;
    }
}

export async function removeThreadMcpServer(userId: number, threadId: string, mcpServerId: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input("threadId", sql.UniqueIdentifier, threadId)
        .input("serverId", sql.UniqueIdentifier, mcpServerId)
        .input("userId", sql.Int, userId)
        .query(`
            DELETE tm FROM ChatThreadMcpServers tm
            INNER JOIN ChatThreads t ON t.id = tm.thread_id
            WHERE tm.thread_id = @threadId AND tm.mcp_server_id = @serverId AND t.user_id = @userId
        `);
}

// =============================================================================
// ADMIN: EXTERNAL MCP SERVERS REGISTRY
// =============================================================================

export async function listExternalMcpServers(includeDisabled = false): Promise<ChatExternalMcpServer[]> {
    const pool = await getPool();
    const where = includeDisabled ? "" : "WHERE is_enabled = 1";
    const res = await pool.request().query(`
        SELECT id, [key], name, transport, url, auth_type, auth_secret_ref, is_enabled, created_at, updated_at
        FROM ChatExternalMcpServers
        ${where}
        ORDER BY name
    `);
    return res.recordset.map(mapMcpServer);
}

export async function getExternalMcpServer(id: string): Promise<ChatExternalMcpServer | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`SELECT TOP 1 * FROM ChatExternalMcpServers WHERE id = @id`);
    return res.recordset[0] ? mapMcpServer(res.recordset[0]) : null;
}

export async function createExternalMcpServer(data: Omit<ChatExternalMcpServer, "id" | "created_at" | "updated_at">): Promise<ChatExternalMcpServer> {
    const pool = await getPool();
    const res = await pool.request()
        .input("key", sql.NVarChar, data.key)
        .input("name", sql.NVarChar, data.name)
        .input("transport", sql.NVarChar, data.transport)
        .input("url", sql.NVarChar, data.url)
        .input("authType", sql.NVarChar, data.auth_type)
        .input("authSecretRef", sql.NVarChar, data.auth_secret_ref)
        .input("isEnabled", sql.Bit, data.is_enabled ? 1 : 0)
        .query(`
            INSERT INTO ChatExternalMcpServers ([key], name, transport, url, auth_type, auth_secret_ref, is_enabled)
            OUTPUT INSERTED.*
            VALUES (@key, @name, @transport, @url, @authType, @authSecretRef, @isEnabled)
        `);
    return mapMcpServer(res.recordset[0]);
}

export async function updateExternalMcpServer(id: string, patch: Partial<Omit<ChatExternalMcpServer, "id" | "created_at" | "updated_at">>): Promise<void> {
    const setters: string[] = ["updated_at = SYSUTCDATETIME()"];
    const pool = await getPool();
    const req = pool.request().input("id", sql.UniqueIdentifier, id);
    if (patch.key !== undefined) { setters.push("[key] = @key"); req.input("key", sql.NVarChar, patch.key); }
    if (patch.name !== undefined) { setters.push("name = @name"); req.input("name", sql.NVarChar, patch.name); }
    if (patch.transport !== undefined) { setters.push("transport = @transport"); req.input("transport", sql.NVarChar, patch.transport); }
    if (patch.url !== undefined) { setters.push("url = @url"); req.input("url", sql.NVarChar, patch.url); }
    if (patch.auth_type !== undefined) { setters.push("auth_type = @authType"); req.input("authType", sql.NVarChar, patch.auth_type); }
    if (patch.auth_secret_ref !== undefined) { setters.push("auth_secret_ref = @authSecretRef"); req.input("authSecretRef", sql.NVarChar, patch.auth_secret_ref); }
    if (patch.is_enabled !== undefined) { setters.push("is_enabled = @isEnabled"); req.input("isEnabled", sql.Bit, patch.is_enabled ? 1 : 0); }
    await req.query(`UPDATE ChatExternalMcpServers SET ${setters.join(", ")} WHERE id = @id`);
}

export async function deleteExternalMcpServer(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request().input("id", sql.UniqueIdentifier, id).query("DELETE FROM ChatExternalMcpServers WHERE id = @id");
}

// =============================================================================
// ADMIN: KNOWN REPOS REGISTRY
// =============================================================================

export async function listKnownRepos(includeDisabled = false): Promise<ChatKnownRepo[]> {
    const pool = await getPool();
    const where = includeDisabled ? "" : "WHERE is_enabled = 1";
    const res = await pool.request().query(`
        SELECT id, [key], name, source, owner, repo_name, default_branch, kind, is_enabled, created_at, updated_at
        FROM ChatKnownRepos
        ${where}
        ORDER BY name
    `);
    return res.recordset.map(mapRepo);
}

export async function getKnownRepo(id: string): Promise<ChatKnownRepo | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("id", sql.UniqueIdentifier, id)
        .query(`SELECT TOP 1 * FROM ChatKnownRepos WHERE id = @id`);
    return res.recordset[0] ? mapRepo(res.recordset[0]) : null;
}

export async function getKnownRepoByKey(key: string): Promise<ChatKnownRepo | null> {
    const pool = await getPool();
    const res = await pool.request()
        .input("key", sql.NVarChar, key)
        .query(`SELECT TOP 1 * FROM ChatKnownRepos WHERE [key] = @key`);
    return res.recordset[0] ? mapRepo(res.recordset[0]) : null;
}

export async function createKnownRepo(data: Omit<ChatKnownRepo, "id" | "created_at" | "updated_at">): Promise<ChatKnownRepo> {
    const pool = await getPool();
    const res = await pool.request()
        .input("key", sql.NVarChar, data.key)
        .input("name", sql.NVarChar, data.name)
        .input("source", sql.NVarChar, data.source)
        .input("owner", sql.NVarChar, data.owner)
        .input("repoName", sql.NVarChar, data.repo_name)
        .input("defaultBranch", sql.NVarChar, data.default_branch)
        .input("kind", sql.NVarChar, data.kind)
        .input("isEnabled", sql.Bit, data.is_enabled ? 1 : 0)
        .query(`
            INSERT INTO ChatKnownRepos ([key], name, source, owner, repo_name, default_branch, kind, is_enabled)
            OUTPUT INSERTED.*
            VALUES (@key, @name, @source, @owner, @repoName, @defaultBranch, @kind, @isEnabled)
        `);
    return mapRepo(res.recordset[0]);
}

export async function updateKnownRepo(id: string, patch: Partial<Omit<ChatKnownRepo, "id" | "created_at" | "updated_at">>): Promise<void> {
    const setters: string[] = ["updated_at = SYSUTCDATETIME()"];
    const pool = await getPool();
    const req = pool.request().input("id", sql.UniqueIdentifier, id);
    if (patch.key !== undefined) { setters.push("[key] = @key"); req.input("key", sql.NVarChar, patch.key); }
    if (patch.name !== undefined) { setters.push("name = @name"); req.input("name", sql.NVarChar, patch.name); }
    if (patch.source !== undefined) { setters.push("source = @source"); req.input("source", sql.NVarChar, patch.source); }
    if (patch.owner !== undefined) { setters.push("owner = @owner"); req.input("owner", sql.NVarChar, patch.owner); }
    if (patch.repo_name !== undefined) { setters.push("repo_name = @repoName"); req.input("repoName", sql.NVarChar, patch.repo_name); }
    if (patch.default_branch !== undefined) { setters.push("default_branch = @defaultBranch"); req.input("defaultBranch", sql.NVarChar, patch.default_branch); }
    if (patch.kind !== undefined) { setters.push("kind = @kind"); req.input("kind", sql.NVarChar, patch.kind); }
    if (patch.is_enabled !== undefined) { setters.push("is_enabled = @isEnabled"); req.input("isEnabled", sql.Bit, patch.is_enabled ? 1 : 0); }
    await req.query(`UPDATE ChatKnownRepos SET ${setters.join(", ")} WHERE id = @id`);
}

export async function deleteKnownRepo(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request().input("id", sql.UniqueIdentifier, id).query("DELETE FROM ChatKnownRepos WHERE id = @id");
}
