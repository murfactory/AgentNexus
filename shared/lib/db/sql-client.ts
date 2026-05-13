import sql from 'mssql';

// Configuration from environment variables
const config: sql.config = {
    server: process.env.AZURE_SQL_SERVER || '', 
    database: process.env.AZURE_SQL_DATABASE || '',
    user: process.env.AZURE_SQL_USER,
    password: process.env.AZURE_SQL_PASSWORD,
    options: {
        encrypt: true,
        trustServerCertificate: false // Set to true if using self-signed certs or local dev
    },
    connectionTimeout: 5000,  // 5s instead of default 15s
    requestTimeout: 10000,    // 10s per query
    pool: {
        max: 10,
        min: 0,
        idleTimeoutMillis: 30000
    }
};

let pool: sql.ConnectionPool | null = null;
let lastConnectionError: number = 0; // timestamp of last failed connection
const CONNECTION_RETRY_DELAY = 30000; // don't retry for 30s after failure

// Singleton pool provider
export async function getPool(): Promise<sql.ConnectionPool> {
    if (!pool) {
        if (!config.server || !config.database) {
            throw new Error("Azure SQL configuration missing. Please set AZURE_SQL_SERVER and AZURE_SQL_DATABASE.");
        }
        // Don't retry connection if it failed recently
        if (lastConnectionError && Date.now() - lastConnectionError < CONNECTION_RETRY_DELAY) {
            throw new Error("Database connection recently failed. Retry in " + Math.ceil((CONNECTION_RETRY_DELAY - (Date.now() - lastConnectionError)) / 1000) + "s.");
        }
        try {
            pool = await sql.connect(config);
            lastConnectionError = 0;
            console.log("Connected to Azure SQL");
        } catch (err) {
            lastConnectionError = Date.now();
            console.error("Database connection failed:", err);
            throw err;
        }
    }
    return pool;
}

/**
 * @deprecated Race-prone — `sp_set_session_context` may land on a different
 * pool connection than the subsequent query, so RLS predicates evaluate against
 * a NULL `user_email` and BLOCK PREDICATE INSERTs fail. Use `withRlsContext()`
 * which binds both calls to one connection via a transaction.
 *
 * Kept temporarily for backward compat — no callers should remain after the
 * workspace RLS fix.
 */
export async function getPoolWithContext(userEmail: string): Promise<sql.ConnectionPool> {
    const p = await getPool();
    await p.request()
        .input('email', sql.NVarChar, userEmail)
        .query("EXEC sp_set_session_context @key = N'user_email', @value = @email");
    return p;
}

/**
 * Run `fn` with `SESSION_CONTEXT(N'user_email')` set on the SAME physical
 * connection — required for Row-Level Security predicates (see migration 004).
 *
 * Implementation: wraps the work in a `sql.Transaction`. All requests created
 * via the `req()` factory share the transaction's single connection, so
 * `sp_set_session_context` and any user query are guaranteed to land together
 * on one connection. Without this, the singleton pool can put the
 * `sp_set_session_context` call and the subsequent INSERT on different
 * connections, leaving `SESSION_CONTEXT('user_email') = NULL` for the INSERT,
 * which causes Azure SQL's BLOCK PREDICATE to reject the row.
 *
 * Use this for any read/write against tables that have an RLS policy
 * (WorkspaceTodos, WorkspaceNotes, WorkspaceTimeEntries).
 *
 * The `req()` factory returns a fresh `sql.Request` bound to the transaction
 * each call — important because mssql forbids reusing a Request for multiple
 * `.query()` calls within the same transaction.
 *
 * Throws on error — callers decide how to translate (or use `withDb` for the
 * sanitized wrapper).
 */
export async function withRlsContext<T>(
    userEmail: string,
    fn: (req: () => sql.Request) => Promise<T>
): Promise<T> {
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        await new sql.Request(tx)
            .input('email', sql.NVarChar, userEmail)
            .query("EXEC sp_set_session_context @key = N'user_email', @value = @email");
        const result = await fn(() => new sql.Request(tx));
        await tx.commit();
        return result;
    } catch (err) {
        try { await tx.rollback(); } catch { /* rollback may fail if tx already aborted */ }
        throw err;
    }
}

/**
 * Map a thrown DB error onto a `{ error, status }` shape that is safe to send
 * to the browser. Hides raw SQL/Azure error text (which can leak schema or
 * predicate logic — see audit F3) while still giving a useful hint for the
 * common cases.
 *
 * Logs the original message via `console.error('[DB Error]', ...)` so server
 * operators can still debug.
 */
export function sanitizeDbError(err: any): { error: string; status: number } {
    const message: string = err?.message || 'Unknown database error';
    console.error('[DB Error]', message);

    if (message.includes('configuration missing')) {
        return { error: 'Datenbank ist nicht konfiguriert. Bitte Administrator kontaktieren.', status: 503 };
    }
    if (message.includes('connection') || message.includes('ECONNREFUSED') || message.includes('ETIMEOUT')) {
        return { error: 'Datenbank-Verbindung fehlgeschlagen. Bitte später erneut versuchen.', status: 503 };
    }
    // Azure SQL RLS BLOCK PREDICATE violation — surface as a permission error
    // (HTTP 403) without leaking the predicate / table name in the response.
    if (
        message.includes('block predicate') ||
        err?.number === 297 ||
        (err?.code === 'EREQUEST' && message.toLowerCase().includes('block'))
    ) {
        return { error: 'Du hast keine Berechtigung für diese Aktion.', status: 403 };
    }
    return { error: 'Datenbankfehler — bitte später erneut versuchen.', status: 500 };
}

/**
 * Safe DB wrapper for API routes.
 * Handles connection errors gracefully and returns a typed error response.
 */
export async function withDb<T>(
    userEmail: string,
    fn: (pool: sql.ConnectionPool) => Promise<T>
): Promise<{ data?: T; error?: string; status?: number }> {
    try {
        const p = await getPoolWithContext(userEmail);
        const data = await fn(p);
        return { data };
    } catch (err: any) {
        return sanitizeDbError(err);
    }
}

// --- Types ---

export interface AgentSession {
    id: string;
    userId: string;
    currentAgentId: string;
    title?: string;
    state?: string; // JSON
    createdAt?: Date;
    updatedAt?: Date;
}

export interface AgentMessage {
    sessionId: string;
    role: string;
    content: string;
    agentId?: string;
    toolCalls?: string;
    timestamp?: Date;
}

export interface CustomAgent {
    id: string;
    name: string;
    icon?: string;
    role?: string;
    systemPrompt: string;
    modelId: string;
    temperature: number;
    mcpServers: any[];
    skills: string[]; // IDs
    canHandoffTo: string[]; // IDs
}

// --- Data Access Helpers ---

export async function getSession(sessionId: string): Promise<AgentSession | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.NVarChar, sessionId)
        .query('SELECT * FROM AgentSessions WHERE id = @id');
    
    return result.recordset[0] || null;
}

export async function saveSession(session: AgentSession): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.NVarChar, session.id)
        .input('userId', sql.NVarChar, session.userId)
        .input('currentAgentId', sql.NVarChar, session.currentAgentId)
        .input('title', sql.NVarChar, session.title || 'New Chat')
        .input('state', sql.NVarChar, session.state)
        .query(`
            MERGE AgentSessions AS target
            USING (SELECT @id AS id) AS source
            ON target.id = source.id
            WHEN MATCHED THEN
                UPDATE SET state = @state, currentAgentId = @currentAgentId, updatedAt = GETUTCDATE()
            WHEN NOT MATCHED THEN
                INSERT (id, userId, currentAgentId, title, state)
                VALUES (@id, @userId, @currentAgentId, @title, @state);
        `);
}

export async function addMessage(msg: AgentMessage): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('sessionId', sql.NVarChar, msg.sessionId)
        .input('role', sql.NVarChar, msg.role)
        .input('content', sql.NVarChar, msg.content)
        .input('agentId', sql.NVarChar, msg.agentId)
        .input('toolCalls', sql.NVarChar, msg.toolCalls)
        .query(`
            INSERT INTO AgentMessages (sessionId, role, content, agentId, toolCalls)
            VALUES (@sessionId, @role, @content, @agentId, @toolCalls)
        `);
}

export async function getMessages(sessionId: string): Promise<AgentMessage[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('sessionId', sql.NVarChar, sessionId)
        .query('SELECT * FROM AgentMessages WHERE sessionId = @sessionId ORDER BY timestamp ASC');
    
    return result.recordset;
}

export async function getCustomAgent(agentId: string): Promise<CustomAgent | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.NVarChar, agentId)
        .query('SELECT * FROM CustomAgents WHERE id = @id');
    
    const row = result.recordset[0];
    if (!row) return null;

    // Parse JSON fields
    return {
        ...row,
        mcpServers: row.mcpServers ? JSON.parse(row.mcpServers) : [],
        skills: row.skills ? JSON.parse(row.skills) : [],
        canHandoffTo: row.canHandoffTo ? JSON.parse(row.canHandoffTo) : []
    };
}
