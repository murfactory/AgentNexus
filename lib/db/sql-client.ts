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
 * Get a pool with RLS session context set.
 * This ensures Row-Level Security filters data for the given user.
 * Call this instead of getPool() in API routes.
 */
export async function getPoolWithContext(userEmail: string): Promise<sql.ConnectionPool> {
    const p = await getPool();
    await p.request()
        .input('email', sql.NVarChar, userEmail)
        .query("EXEC sp_set_session_context @key = N'user_email', @value = @email");
    return p;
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
        const message = err?.message || 'Unknown database error';
        console.error('[DB Error]', message);
        if (message.includes('configuration missing')) {
            return { error: 'Database not configured. Contact your administrator.', status: 503 };
        }
        if (message.includes('connection') || message.includes('ECONNREFUSED') || message.includes('ETIMEOUT')) {
            return { error: 'Database connection failed. Please try again later.', status: 503 };
        }
        return { error: message, status: 500 };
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
    // Upsert logic
    const exists = await getSession(session.id);
    
    if (exists) {
        await pool.request()
            .input('id', sql.NVarChar, session.id)
            .input('state', sql.NVarChar, session.state)
            .input('currentAgentId', sql.NVarChar, session.currentAgentId)
            .input('updatedAt', sql.DateTime2, new Date())
            .query(`
                UPDATE AgentSessions 
                SET state = @state, currentAgentId = @currentAgentId, updatedAt = @updatedAt 
                WHERE id = @id
            `);
    } else {
        await pool.request()
            .input('id', sql.NVarChar, session.id)
            .input('userId', sql.NVarChar, session.userId)
            .input('currentAgentId', sql.NVarChar, session.currentAgentId)
            .input('title', sql.NVarChar, session.title || 'New Chat')
            .input('state', sql.NVarChar, session.state)
            .query(`
                INSERT INTO AgentSessions (id, userId, currentAgentId, title, state)
                VALUES (@id, @userId, @currentAgentId, @title, @state)
            `);
    }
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
