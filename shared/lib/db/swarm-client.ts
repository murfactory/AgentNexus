import sql from 'mssql';
import { getPool } from './sql-client';
import type {
    SwarmWorkspace,
    SwarmAgent,
    SwarmTask,
    SwarmMessage,
    SwarmFullState,
    TeamConfig,
    SwarmSettings,
    SwarmAgentRole,
    SwarmAgentStatus,
    SwarmTaskStatus,
    SwarmMessageSeverity,
} from '@/features/swarm/lib/types';

// =============================================
// HELPERS
// =============================================

function parseJson<T>(value: string | null, fallback: T): T {
    if (!value) return fallback;
    try { return JSON.parse(value); } catch { return fallback; }
}

function toWorkspace(row: any): SwarmWorkspace {
    return {
        ...row,
        team_config: parseJson(row.team_config, { coordinator: 1, builder: 2, scout: 1, reviewer: 1 }),
        settings: parseJson(row.settings, {}),
    };
}

function toAgent(row: any): SwarmAgent {
    return {
        ...row,
        assigned_files: parseJson(row.assigned_files, []),
    };
}

function toTask(row: any): SwarmTask {
    return {
        ...row,
        file_ownership: parseJson(row.file_ownership, []),
        dependencies: parseJson(row.dependencies, []),
    };
}

// =============================================
// WORKSPACES
// =============================================

export async function createSwarmWorkspace(
    userId: string,
    name: string,
    mission: string,
    teamConfig: TeamConfig,
    settings: SwarmSettings = {}
): Promise<SwarmWorkspace> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .input('name', sql.NVarChar, name)
        .input('mission', sql.NVarChar, mission)
        .input('teamConfig', sql.NVarChar, JSON.stringify(teamConfig))
        .input('settings', sql.NVarChar, JSON.stringify(settings))
        .query(`
            INSERT INTO SwarmWorkspaces (user_id, name, mission, team_config, settings)
            OUTPUT INSERTED.*
            VALUES (@userId, @name, @mission, @teamConfig, @settings)
        `);
    return toWorkspace(result.recordset[0]);
}

export async function getSwarmWorkspaces(userId: string): Promise<SwarmWorkspace[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query(`
            SELECT w.*,
                (SELECT COUNT(*) FROM SwarmAgents WHERE swarm_id = w.id) as agent_count,
                (SELECT COUNT(*) FROM SwarmTasks WHERE swarm_id = w.id) as task_count
            FROM SwarmWorkspaces w
            WHERE w.user_id = @userId
            ORDER BY w.created_at DESC
        `);
    return result.recordset.map(toWorkspace);
}

export async function getSwarmWorkspace(id: string): Promise<SwarmWorkspace | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('SELECT * FROM SwarmWorkspaces WHERE id = @id');
    return result.recordset[0] ? toWorkspace(result.recordset[0]) : null;
}

export async function updateSwarmStatus(
    id: string,
    status: string,
    extra?: { result_summary?: string; started_at?: Date; finished_at?: Date }
): Promise<SwarmWorkspace | null> {
    const pool = await getPool();
    const setClauses = ['status = @status', 'updated_at = GETUTCDATE()'];
    const request = pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .input('status', sql.NVarChar, status);

    if (extra?.result_summary !== undefined) {
        request.input('summary', sql.NVarChar, extra.result_summary);
        setClauses.push('result_summary = @summary');
    }
    if (extra?.started_at !== undefined) {
        request.input('startedAt', sql.DateTime2, extra.started_at);
        setClauses.push('started_at = @startedAt');
    }
    if (extra?.finished_at !== undefined) {
        request.input('finishedAt', sql.DateTime2, extra.finished_at);
        setClauses.push('finished_at = @finishedAt');
    }

    const result = await request.query(
        `UPDATE SwarmWorkspaces SET ${setClauses.join(', ')} OUTPUT INSERTED.* WHERE id = @id`
    );
    return result.recordset[0] ? toWorkspace(result.recordset[0]) : null;
}

export async function deleteSwarmWorkspace(id: string, userId: string): Promise<boolean> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .input('userId', sql.NVarChar, userId)
        .query('DELETE FROM SwarmWorkspaces WHERE id = @id AND user_id = @userId');
    return (result.rowsAffected[0] || 0) > 0;
}

// =============================================
// AGENTS
// =============================================

export async function createSwarmAgent(
    swarmId: string,
    role: SwarmAgentRole,
    agentName: string,
    agentIndex: number = 0
): Promise<SwarmAgent> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .input('role', sql.NVarChar, role)
        .input('agentName', sql.NVarChar, agentName)
        .input('agentIndex', sql.Int, agentIndex)
        .query(`
            INSERT INTO SwarmAgents (swarm_id, role, agent_name, agent_index)
            OUTPUT INSERTED.*
            VALUES (@swarmId, @role, @agentName, @agentIndex)
        `);
    return toAgent(result.recordset[0]);
}

export async function getSwarmAgents(swarmId: string): Promise<SwarmAgent[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .query('SELECT * FROM SwarmAgents WHERE swarm_id = @swarmId ORDER BY role, agent_index');
    return result.recordset.map(toAgent);
}

export async function updateSwarmAgent(
    id: string,
    fields: Partial<Pick<SwarmAgent, 'status' | 'current_task' | 'assigned_files' | 'message_count' | 'runtime_seconds' | 'last_output' | 'last_activity'>>
): Promise<SwarmAgent | null> {
    const pool = await getPool();
    const setClauses: string[] = [];
    const request = pool.request().input('id', sql.UniqueIdentifier, id);

    if (fields.status !== undefined) {
        request.input('status', sql.NVarChar, fields.status);
        setClauses.push('status = @status');
    }
    if (fields.current_task !== undefined) {
        request.input('currentTask', sql.NVarChar, fields.current_task);
        setClauses.push('current_task = @currentTask');
    }
    if (fields.assigned_files !== undefined) {
        request.input('assignedFiles', sql.NVarChar, JSON.stringify(fields.assigned_files));
        setClauses.push('assigned_files = @assignedFiles');
    }
    if (fields.message_count !== undefined) {
        request.input('msgCount', sql.Int, fields.message_count);
        setClauses.push('message_count = @msgCount');
    }
    if (fields.runtime_seconds !== undefined) {
        request.input('runtime', sql.Int, fields.runtime_seconds);
        setClauses.push('runtime_seconds = @runtime');
    }
    if (fields.last_output !== undefined) {
        request.input('lastOutput', sql.NVarChar, fields.last_output);
        setClauses.push('last_output = @lastOutput');
    }
    if (fields.last_activity !== undefined) {
        setClauses.push('last_activity = GETUTCDATE()');
    }

    if (setClauses.length === 0) return null;

    const result = await request.query(
        `UPDATE SwarmAgents SET ${setClauses.join(', ')} OUTPUT INSERTED.* WHERE id = @id`
    );
    return result.recordset[0] ? toAgent(result.recordset[0]) : null;
}

// =============================================
// TASKS
// =============================================

export async function createSwarmTask(
    swarmId: string,
    title: string,
    fields?: {
        description?: string;
        agent_id?: string;
        file_ownership?: string[];
        dependencies?: string[];
        knowledge?: string;
    }
): Promise<SwarmTask> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .input('title', sql.NVarChar, title)
        .input('description', sql.NVarChar, fields?.description || null)
        .input('agentId', sql.UniqueIdentifier, fields?.agent_id || null)
        .input('fileOwnership', sql.NVarChar, fields?.file_ownership ? JSON.stringify(fields.file_ownership) : null)
        .input('dependencies', sql.NVarChar, fields?.dependencies ? JSON.stringify(fields.dependencies) : null)
        .input('knowledge', sql.NVarChar, fields?.knowledge || null)
        .query(`
            INSERT INTO SwarmTasks (swarm_id, title, description, agent_id, file_ownership, dependencies, knowledge)
            OUTPUT INSERTED.*
            VALUES (@swarmId, @title, @description, @agentId, @fileOwnership, @dependencies, @knowledge)
        `);
    return toTask(result.recordset[0]);
}

export async function getSwarmTasks(swarmId: string): Promise<SwarmTask[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .query('SELECT * FROM SwarmTasks WHERE swarm_id = @swarmId ORDER BY created_at ASC');
    return result.recordset.map(toTask);
}

export async function updateSwarmTask(
    id: string,
    fields: Partial<Pick<SwarmTask, 'status' | 'agent_id' | 'file_ownership' | 'dependencies' | 'knowledge' | 'result' | 'description'>>
): Promise<SwarmTask | null> {
    const pool = await getPool();
    const setClauses = ['updated_at = GETUTCDATE()'];
    const request = pool.request().input('id', sql.UniqueIdentifier, id);

    if (fields.status !== undefined) {
        request.input('status', sql.NVarChar, fields.status);
        setClauses.push('status = @status');
    }
    if (fields.agent_id !== undefined) {
        request.input('agentId', sql.UniqueIdentifier, fields.agent_id);
        setClauses.push('agent_id = @agentId');
    }
    if (fields.file_ownership !== undefined) {
        request.input('fileOwnership', sql.NVarChar, JSON.stringify(fields.file_ownership));
        setClauses.push('file_ownership = @fileOwnership');
    }
    if (fields.dependencies !== undefined) {
        request.input('deps', sql.NVarChar, JSON.stringify(fields.dependencies));
        setClauses.push('dependencies = @deps');
    }
    if (fields.knowledge !== undefined) {
        request.input('knowledge', sql.NVarChar, fields.knowledge);
        setClauses.push('knowledge = @knowledge');
    }
    if (fields.result !== undefined) {
        request.input('result', sql.NVarChar, fields.result);
        setClauses.push('result = @result');
    }
    if (fields.description !== undefined) {
        request.input('description', sql.NVarChar, fields.description);
        setClauses.push('description = @description');
    }

    const result = await request.query(
        `UPDATE SwarmTasks SET ${setClauses.join(', ')} OUTPUT INSERTED.* WHERE id = @id`
    );
    return result.recordset[0] ? toTask(result.recordset[0]) : null;
}

// =============================================
// MESSAGES (Shared Mailbox)
// =============================================

export async function addSwarmMessage(
    swarmId: string,
    fromAgentId: string | null,
    toAgentId: string | null,
    severity: SwarmMessageSeverity,
    content: string
): Promise<SwarmMessage> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .input('fromAgentId', sql.UniqueIdentifier, fromAgentId)
        .input('toAgentId', sql.UniqueIdentifier, toAgentId)
        .input('severity', sql.NVarChar, severity)
        .input('content', sql.NVarChar, content)
        .query(`
            INSERT INTO SwarmMessages (swarm_id, from_agent_id, to_agent_id, severity, content)
            OUTPUT INSERTED.*
            VALUES (@swarmId, @fromAgentId, @toAgentId, @severity, @content)
        `);

    // Increment message count on sender agent
    if (fromAgentId) {
        await pool.request()
            .input('agentId', sql.UniqueIdentifier, fromAgentId)
            .query('UPDATE SwarmAgents SET message_count = message_count + 1 WHERE id = @agentId');
    }

    return result.recordset[0];
}

export async function getSwarmMessages(
    swarmId: string,
    opts?: { since?: string; agentId?: string; limit?: number }
): Promise<SwarmMessage[]> {
    const pool = await getPool();
    const conditions = ['m.swarm_id = @swarmId'];
    const request = pool.request().input('swarmId', sql.UniqueIdentifier, swarmId);

    if (opts?.since) {
        request.input('since', sql.DateTime2, new Date(opts.since));
        conditions.push('m.created_at > @since');
    }
    if (opts?.agentId) {
        request.input('agentId', sql.UniqueIdentifier, opts.agentId);
        conditions.push('(m.from_agent_id = @agentId OR m.to_agent_id = @agentId OR m.to_agent_id IS NULL)');
    }

    const limit = opts?.limit ?? 100;

    const result = await request.query(`
        SELECT TOP(${limit})
            m.*,
            fa.agent_name as from_agent_name,
            fa.role as from_agent_role,
            ta.agent_name as to_agent_name
        FROM SwarmMessages m
        LEFT JOIN SwarmAgents fa ON m.from_agent_id = fa.id
        LEFT JOIN SwarmAgents ta ON m.to_agent_id = ta.id
        WHERE ${conditions.join(' AND ')}
        ORDER BY m.created_at DESC
    `);
    return result.recordset.reverse(); // chronological order
}

// =============================================
// FULL STATE (for polling / SSE)
// =============================================

export async function getSwarmFullState(swarmId: string): Promise<SwarmFullState | null> {
    const workspace = await getSwarmWorkspace(swarmId);
    if (!workspace) return null;

    const [agents, tasks, messages] = await Promise.all([
        getSwarmAgents(swarmId),
        getSwarmTasks(swarmId),
        getSwarmMessages(swarmId, { limit: 50 }),
    ]);

    return { workspace, agents, tasks, messages };
}

// =============================================
// FILE OWNERSHIP CHECK
// =============================================

export async function checkFileOwnership(
    swarmId: string,
    agentId: string,
    filePath: string
): Promise<{ owned: boolean; owner?: string }> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .query(`
            SELECT t.id, t.agent_id, a.agent_name, t.file_ownership
            FROM SwarmTasks t
            JOIN SwarmAgents a ON t.agent_id = a.id
            WHERE t.swarm_id = @swarmId
            AND t.status IN ('todo', 'in_progress', 'in_review')
            AND t.file_ownership IS NOT NULL
        `);

    for (const row of result.recordset) {
        const files: string[] = parseJson(row.file_ownership, []);
        if (files.includes(filePath) && row.agent_id !== agentId) {
            return { owned: false, owner: row.agent_name };
        }
    }
    return { owned: true };
}
