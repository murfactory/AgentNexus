import sql from 'mssql';
import { getPool } from './sql-client';
import type {
    AgentSkill,
    AgentSkillVersion,
    TeamTemplate,
    SwarmAgent,
    SwarmMessage,
    SwarmMessageTargetType,
    McpConnection,
} from '@/features/swarm/lib/types-v3';

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
    if (!raw) return fallback;
    try { return JSON.parse(raw) as T; } catch { return fallback; }
}

/**
 * Atomically add `amountEur` to SwarmWorkspaces.total_llm_cost_eur.
 * Used by agent-executor after each generateText call.
 */
export async function addLlmCost(swarmId: string, amountEur: number): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, swarmId)
        .input('amt', sql.Decimal(10, 4), amountEur)
        .query(`
            UPDATE SwarmWorkspaces
               SET total_llm_cost_eur = ISNULL(total_llm_cost_eur, 0) + @amt
             WHERE id = @id
        `);
}

/**
 * Read all skills for a user with their currently-active prompt_snippet
 * resolved from SwarmAgentSkillVersions (active_version_id pointer).
 */
export async function getUserSkillsWithActiveVersion(userId: string): Promise<AgentSkill[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('uid', sql.NVarChar, userId)
        .query(`
            SELECT
              s.id, s.user_id, s.name, s.description, s.category,
              ISNULL(v.prompt_snippet, s.prompt_snippet) AS prompt_snippet,
              s.additional_tool_ids, s.additional_mcp_ids,
              s.default_attachments, s.compatible_role_ids,
              s.active_version_id, s.total_versions, s.last_learned_at,
              s.is_published, s.created_by, s.created_at, s.updated_at
            FROM SwarmAgentSkills s
            LEFT JOIN SwarmAgentSkillVersions v ON v.id = s.active_version_id
            WHERE s.user_id = @uid OR s.is_published = 1
        `);
    return result.recordset.map((r: any) => ({
        ...r,
        additional_tool_ids: parseJson(r.additional_tool_ids, []),
        additional_mcp_ids: parseJson(r.additional_mcp_ids, []),
        default_attachments: parseJson(r.default_attachments, []),
        compatible_role_ids: parseJson(r.compatible_role_ids, null),
    }));
}

/**
 * Insert a SwarmMessage from a User (operator), not from an agent.
 * One of from_agent_id/from_user_id must be set; here from_user_id is set.
 */
export async function addOperatorMessage(args: {
    swarmId: string;
    fromUserId: string;
    targetType: SwarmMessageTargetType;
    toAgentId?: string | null;
    channelId?: string | null;
    content: string;
}): Promise<{ id: string }> {
    const pool = await getPool();
    const result = await pool.request()
        .input('sid', sql.UniqueIdentifier, args.swarmId)
        .input('uid', sql.NVarChar, args.fromUserId)
        .input('to', sql.UniqueIdentifier, args.toAgentId ?? null)
        .input('cid', sql.UniqueIdentifier, args.channelId ?? null)
        .input('tt', sql.NVarChar, args.targetType)
        .input('mt', sql.NVarChar, args.targetType === 'channel' ? 'channel' : args.targetType === 'direct' || args.targetType === 'lead' ? 'direct' : 'broadcast')
        .input('sev', sql.NVarChar, 'info')
        .input('content', sql.NVarChar, args.content)
        .query(`
            INSERT INTO SwarmMessages
                (swarm_id, from_agent_id, from_user_id, to_agent_id, channel_id,
                 message_type, target_type, severity, content)
            OUTPUT INSERTED.id
            VALUES (@sid, NULL, @uid, @to, @cid, @mt, @tt, @sev, @content);
        `);
    return { id: result.recordset[0].id };
}

/**
 * Get operator messages addressed to this agent since `since` (ISO string).
 * Includes:
 *  - broadcast (target_type='broadcast')
 *  - lead (target_type='lead' AND agent is the lead)
 *  - direct (target_type='direct' AND to_agent_id = agentId)
 *  - channel (target_type='channel' AND channel_id ∈ subscriptions)
 */
export async function getOperatorMessagesForAgent(args: {
    swarmId: string;
    agentId: string;
    isLead: boolean;
    since: string;
}): Promise<SwarmMessage[]> {
    const pool = await getPool();
    const r = await pool.request()
        .input('sid', sql.UniqueIdentifier, args.swarmId)
        .input('aid', sql.UniqueIdentifier, args.agentId)
        .input('isLead', sql.Bit, args.isLead ? 1 : 0)
        .input('since', sql.DateTime2, args.since)
        .query(`
            SELECT m.*
              FROM SwarmMessages m
             WHERE m.swarm_id = @sid
               AND m.from_user_id IS NOT NULL
               AND m.created_at > @since
               AND (
                    m.target_type = 'broadcast'
                 OR (m.target_type = 'lead' AND @isLead = 1)
                 OR (m.target_type = 'direct' AND m.to_agent_id = @aid)
                 OR (m.target_type = 'channel' AND EXISTS (
                        SELECT 1 FROM SwarmChannelSubscriptions s
                         WHERE s.channel_id = m.channel_id AND s.agent_id = @aid
                    ))
               )
             ORDER BY m.created_at ASC
        `);
    return r.recordset.map((row: any) => ({
        ...row,
        attachments: parseJson(row.attachments, null),
    })) as SwarmMessage[];
}

/**
 * Create a new SwarmAgent row spawned by another agent (V3).
 * Returns the inserted row with all required fields populated.
 */
export async function spawnAgentRow(args: {
    swarmId: string;
    roleId: string;
    agentName: string;
    agentIndex: number;
    skillIds: string[];
    spawnedByAgentId: string;
    flowNodeId: string | null;
    spawnReason: string;
    scopeLabel?: string | null;
    scopePaths?: string[] | null;
    allowedSpawnRoleIds?: string[] | null;
    effortLevel: string;
}): Promise<SwarmAgent> {
    const pool = await getPool();
    const r = await pool.request()
        .input('sid', sql.UniqueIdentifier, args.swarmId)
        .input('rid', sql.UniqueIdentifier, args.roleId)
        .input('name', sql.NVarChar, args.agentName)
        .input('idx', sql.Int, args.agentIndex)
        .input('skills', sql.NVarChar, JSON.stringify(args.skillIds))
        .input('spawnedBy', sql.UniqueIdentifier, args.spawnedByAgentId)
        .input('node', sql.NVarChar, args.flowNodeId)
        .input('reason', sql.NVarChar, args.spawnReason)
        .input('scopeLabel', sql.NVarChar, args.scopeLabel ?? null)
        .input('scopePaths', sql.NVarChar, args.scopePaths ? JSON.stringify(args.scopePaths) : null)
        .input('allowed', sql.NVarChar, args.allowedSpawnRoleIds ? JSON.stringify(args.allowedSpawnRoleIds) : null)
        .input('effort', sql.NVarChar, args.effortLevel)
        .query(`
            INSERT INTO SwarmAgents
                (swarm_id, role, role_id, agent_name, agent_index, status, skill_ids,
                 spawned_by_agent_id, is_dynamic, flow_node_id, spawn_reason,
                 scope_label, scope_paths, allowed_spawn_role_ids, effort_level)
            OUTPUT INSERTED.*
            VALUES (@sid, 'agent', @rid, @name, @idx, 'idle', @skills,
                    @spawnedBy, 1, @node, @reason,
                    @scopeLabel, @scopePaths, @allowed, @effort);
        `);
    const row = r.recordset[0];
    return {
        ...row,
        assigned_files: parseJson(row.assigned_files, []),
        skill_ids: parseJson(row.skill_ids, []),
        scope_paths: parseJson(row.scope_paths, null),
        allowed_spawn_role_ids: parseJson(row.allowed_spawn_role_ids, null),
    } as SwarmAgent;
}

// =============================================
// SwarmMcpConnections — Admin CRUD + lookups
// =============================================

/** Map a raw DB row from SwarmMcpConnections to the McpConnection type. */
function mapMcpConnection(row: any): McpConnection {
    return {
        id: String(row.id).toLowerCase(),
        name: row.name,
        description: row.description ?? null,
        transport: row.transport,
        endpoint: row.endpoint ?? null,
        command: row.command ?? null,
        auth_type: row.auth_type,
        auth_secret_ref: row.auth_secret_ref ?? null,
        icon_emoji: row.icon_emoji ?? null,
        is_enabled: !!row.is_enabled,
        is_system: !!row.is_system,
        created_at: row.created_at instanceof Date
            ? row.created_at.toISOString()
            : String(row.created_at ?? ''),
        updated_at: row.updated_at instanceof Date
            ? row.updated_at.toISOString()
            : String(row.updated_at ?? ''),
    };
}

/** List all MCP-Connections, ordered by name. */
export async function listMcpConnections(): Promise<McpConnection[]> {
    const pool = await getPool();
    const r = await pool.request().query(`
        SELECT id, name, description, transport, endpoint, command,
               auth_type, auth_secret_ref, icon_emoji,
               is_enabled, is_system, created_at, updated_at
          FROM SwarmMcpConnections
         ORDER BY name ASC
    `);
    return r.recordset.map(mapMcpConnection);
}

/** Fetch one MCP-Connection by id, or null if not found. */
export async function getMcpConnection(id: string): Promise<McpConnection | null> {
    const pool = await getPool();
    const r = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query(`
            SELECT id, name, description, transport, endpoint, command,
                   auth_type, auth_secret_ref, icon_emoji,
                   is_enabled, is_system, created_at, updated_at
              FROM SwarmMcpConnections
             WHERE id = @id
        `);
    if (r.recordset.length === 0) return null;
    return mapMcpConnection(r.recordset[0]);
}

/**
 * Fetch multiple MCP-Connections by id-array. Order of result is unspecified;
 * unknown ids are silently skipped. Empty input returns an empty array.
 */
export async function getMcpConnectionsByIds(ids: string[]): Promise<McpConnection[]> {
    const cleanIds = ids.filter(Boolean);
    if (cleanIds.length === 0) return [];

    const pool = await getPool();
    const req = pool.request();
    const placeholders: string[] = [];
    cleanIds.forEach((id, i) => {
        const key = `id${i}`;
        req.input(key, sql.UniqueIdentifier, id);
        placeholders.push(`@${key}`);
    });
    const r = await req.query(`
        SELECT id, name, description, transport, endpoint, command,
               auth_type, auth_secret_ref, icon_emoji,
               is_enabled, is_system, created_at, updated_at
          FROM SwarmMcpConnections
         WHERE id IN (${placeholders.join(', ')})
    `);
    return r.recordset.map(mapMcpConnection);
}

export interface CreateMcpConnectionInput {
    name: string;
    description?: string | null;
    transport: 'http' | 'sse' | 'stdio';
    endpoint?: string | null;
    command?: string | null;
    auth_type: 'none' | 'bearer' | 'api_key' | 'github_app';
    auth_secret_ref?: string | null;
    icon_emoji?: string | null;
    is_enabled?: boolean;
    is_system?: boolean;
}

/** Insert a new MCP-Connection row and return it. */
export async function createMcpConnection(
    input: CreateMcpConnectionInput,
): Promise<McpConnection> {
    const pool = await getPool();
    const r = await pool.request()
        .input('name', sql.NVarChar, input.name)
        .input('description', sql.NVarChar, input.description ?? null)
        .input('transport', sql.NVarChar, input.transport)
        .input('endpoint', sql.NVarChar, input.endpoint ?? null)
        .input('command', sql.NVarChar, input.command ?? null)
        .input('auth_type', sql.NVarChar, input.auth_type)
        .input('auth_secret_ref', sql.NVarChar, input.auth_secret_ref ?? null)
        .input('icon_emoji', sql.NVarChar, input.icon_emoji ?? null)
        .input('is_enabled', sql.Bit, input.is_enabled !== false ? 1 : 0)
        .input('is_system', sql.Bit, input.is_system ? 1 : 0)
        .query(`
            INSERT INTO SwarmMcpConnections
                (name, description, transport, endpoint, command,
                 auth_type, auth_secret_ref, icon_emoji, is_enabled, is_system)
            OUTPUT INSERTED.*
            VALUES (@name, @description, @transport, @endpoint, @command,
                    @auth_type, @auth_secret_ref, @icon_emoji, @is_enabled, @is_system);
        `);
    return mapMcpConnection(r.recordset[0]);
}

export type UpdateMcpConnectionInput = Partial<CreateMcpConnectionInput>;

/**
 * Patch a subset of fields on an existing MCP-Connection.
 * Returns the updated row or null if the id is unknown.
 */
export async function updateMcpConnection(
    id: string,
    patch: UpdateMcpConnectionInput,
): Promise<McpConnection | null> {
    const sets: string[] = [];
    const pool = await getPool();
    const req = pool.request().input('id', sql.UniqueIdentifier, id);

    const addStr = (col: string, val: string | null | undefined) => {
        if (val !== undefined) {
            req.input(col, sql.NVarChar, val);
            sets.push(`${col} = @${col}`);
        }
    };

    addStr('name', patch.name);
    addStr('description', patch.description ?? null);
    addStr('transport', patch.transport);
    addStr('endpoint', patch.endpoint ?? null);
    addStr('command', patch.command ?? null);
    addStr('auth_type', patch.auth_type);
    addStr('auth_secret_ref', patch.auth_secret_ref ?? null);
    addStr('icon_emoji', patch.icon_emoji ?? null);

    if (patch.is_enabled !== undefined) {
        req.input('is_enabled', sql.Bit, patch.is_enabled ? 1 : 0);
        sets.push('is_enabled = @is_enabled');
    }
    // is_system is intentionally NOT patchable via this helper — system rows
    // are set only by migrations.

    if (sets.length === 0) {
        // Nothing to update — just return the current row.
        return getMcpConnection(id);
    }

    sets.push('updated_at = GETUTCDATE()');
    const r = await req.query(`
        UPDATE SwarmMcpConnections
           SET ${sets.join(', ')}
         OUTPUT INSERTED.*
         WHERE id = @id
    `);
    if (r.recordset.length === 0) return null;
    return mapMcpConnection(r.recordset[0]);
}

/**
 * Delete an MCP-Connection by id. Returns true if a row was removed.
 * Refuses to delete `is_system = 1` rows (use a migration instead).
 */
export async function deleteMcpConnection(id: string): Promise<boolean> {
    const pool = await getPool();
    const r = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query(`
            DELETE FROM SwarmMcpConnections
             OUTPUT DELETED.id
             WHERE id = @id AND ISNULL(is_system, 0) = 0
        `);
    return r.recordset.length > 0;
}
