import sql from 'mssql';
import { getPool } from './sql-client';
import type {
    AgentSkill,
    AgentSkillVersion,
    SkillVersion,
    SkillVersionSource,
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

// =============================================
// SwarmAgentSkillVersions — M4-1 Skill-Learning-Loop
// =============================================

/** Map a raw SwarmAgentSkillVersions row to the SkillVersion type. */
function mapSkillVersion(row: any): SkillVersion {
    return {
        id: String(row.id).toLowerCase(),
        skill_id: String(row.skill_id).toLowerCase(),
        version_number: Number(row.version_number),
        prompt_snippet: row.prompt_snippet ?? '',
        additional_tool_ids: parseJson<string[]>(row.additional_tool_ids, []),
        status: row.status,
        source: row.source,
        source_swarm_id: row.source_swarm_id ? String(row.source_swarm_id).toLowerCase() : null,
        diff_explanation: row.diff_explanation ?? null,
        signal_summary: row.signal_summary ?? null,
        confidence: row.confidence !== null && row.confidence !== undefined ? Number(row.confidence) : null,
        approved_by: row.approved_by ?? null,
        approved_at: row.approved_at instanceof Date
            ? row.approved_at.toISOString()
            : (row.approved_at ? String(row.approved_at) : null),
        created_at: row.created_at instanceof Date
            ? row.created_at.toISOString()
            : String(row.created_at ?? ''),
        skill_name: row.skill_name ?? undefined,
        current_active_snippet: row.current_active_snippet ?? undefined,
    };
}

/**
 * List all skill-versions in `proposed` status owned by `userId`
 * (joined via SwarmAgentSkills.user_id). Includes the skill name and the
 * currently active prompt_snippet so the inbox can render a diff card
 * without a second round-trip.
 */
export async function listProposedSkillVersionsForUser(
    userId: string,
): Promise<SkillVersion[]> {
    const pool = await getPool();
    const r = await pool.request()
        .input('uid', sql.NVarChar, userId)
        .query(`
            SELECT v.id, v.skill_id, v.version_number, v.prompt_snippet,
                   v.additional_tool_ids, v.status, v.source, v.source_swarm_id,
                   v.diff_explanation, v.signal_summary, v.confidence,
                   v.approved_by, v.approved_at, v.created_at,
                   s.name AS skill_name,
                   av.prompt_snippet AS current_active_snippet
              FROM SwarmAgentSkillVersions v
              JOIN SwarmAgentSkills s ON s.id = v.skill_id
              LEFT JOIN SwarmAgentSkillVersions av ON av.id = s.active_version_id
             WHERE s.user_id = @uid
               AND v.status = 'proposed'
             ORDER BY v.created_at DESC
        `);
    return r.recordset.map(mapSkillVersion);
}

/**
 * Fetch one skill-version by id. Joins the parent skill name and the
 * currently active prompt_snippet for the diff view. Returns null if
 * the id is unknown.
 */
export async function getSkillVersion(id: string): Promise<SkillVersion | null> {
    const pool = await getPool();
    const r = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query(`
            SELECT v.id, v.skill_id, v.version_number, v.prompt_snippet,
                   v.additional_tool_ids, v.status, v.source, v.source_swarm_id,
                   v.diff_explanation, v.signal_summary, v.confidence,
                   v.approved_by, v.approved_at, v.created_at,
                   s.name AS skill_name,
                   av.prompt_snippet AS current_active_snippet
              FROM SwarmAgentSkillVersions v
              JOIN SwarmAgentSkills s ON s.id = v.skill_id
              LEFT JOIN SwarmAgentSkillVersions av ON av.id = s.active_version_id
             WHERE v.id = @id
        `);
    if (r.recordset.length === 0) return null;
    return mapSkillVersion(r.recordset[0]);
}

/**
 * Owner-check helper: returns the user_id that owns `skill_id` (the
 * parent of `versionId`), or null if the version does not exist.
 */
export async function getSkillVersionOwner(versionId: string): Promise<string | null> {
    const pool = await getPool();
    const r = await pool.request()
        .input('id', sql.UniqueIdentifier, versionId)
        .query(`
            SELECT s.user_id
              FROM SwarmAgentSkillVersions v
              JOIN SwarmAgentSkills s ON s.id = v.skill_id
             WHERE v.id = @id
        `);
    if (r.recordset.length === 0) return null;
    return r.recordset[0].user_id ?? null;
}

/**
 * Returns the currently active SkillVersion for a skill (the row pointed
 * to by SwarmAgentSkills.active_version_id), or null on corrupted/missing
 * data. Used by learning-capture to render the "old" snippet for the LLM.
 */
export async function getActiveSkillVersion(skillId: string): Promise<SkillVersion | null> {
    const pool = await getPool();
    const r = await pool.request()
        .input('id', sql.UniqueIdentifier, skillId)
        .query(`
            SELECT v.id, v.skill_id, v.version_number, v.prompt_snippet,
                   v.additional_tool_ids, v.status, v.source, v.source_swarm_id,
                   v.diff_explanation, v.signal_summary, v.confidence,
                   v.approved_by, v.approved_at, v.created_at,
                   s.name AS skill_name
              FROM SwarmAgentSkills s
              JOIN SwarmAgentSkillVersions v ON v.id = s.active_version_id
             WHERE s.id = @id
        `);
    if (r.recordset.length === 0) return null;
    return mapSkillVersion(r.recordset[0]);
}

/** True when this skill already has an open `proposed` version. */
export async function hasOpenProposal(skillId: string): Promise<boolean> {
    const pool = await getPool();
    const r = await pool.request()
        .input('id', sql.UniqueIdentifier, skillId)
        .query(`
            SELECT 1 AS hit
              FROM SwarmAgentSkillVersions
             WHERE skill_id = @id AND status = 'proposed'
        `);
    return r.recordset.length > 0;
}

/**
 * Latest `approved_at` of any rejected version for this skill, or null
 * if no reject has ever happened. Drives the 7-day cool-off in the
 * learning-capture hook (no proposals while a recent reject is in scope).
 */
export async function getRecentRejectedAt(skillId: string): Promise<Date | null> {
    const pool = await getPool();
    const r = await pool.request()
        .input('id', sql.UniqueIdentifier, skillId)
        .query(`
            SELECT TOP 1 approved_at
              FROM SwarmAgentSkillVersions
             WHERE skill_id = @id AND status = 'rejected'
             ORDER BY approved_at DESC
        `);
    if (r.recordset.length === 0) return null;
    const v = r.recordset[0].approved_at;
    if (!v) return null;
    return v instanceof Date ? v : new Date(v);
}

export interface InsertProposedSkillVersionInput {
    skillId: string;
    promptSnippet: string;
    additionalToolIds: string[];
    source: SkillVersionSource;
    sourceSwarmId: string | null;
    diffExplanation: string | null;
    signalSummary: string | null;
    confidence: number | null;
}

/**
 * Insert a new SkillVersion in `proposed` status. The version_number is
 * the current `MAX(version_number)+1` for the parent skill (defaults to 1
 * when no rows exist, although the migration backfills v1 for every
 * skill). Returns the inserted row.
 */
export async function insertProposedSkillVersion(
    input: InsertProposedSkillVersionInput,
): Promise<SkillVersion> {
    const pool = await getPool();
    const r = await pool.request()
        .input('skillId', sql.UniqueIdentifier, input.skillId)
        .input('snippet', sql.NVarChar, input.promptSnippet)
        .input('tools', sql.NVarChar, JSON.stringify(input.additionalToolIds ?? []))
        .input('source', sql.NVarChar, input.source)
        .input('swarmId', sql.UniqueIdentifier, input.sourceSwarmId)
        .input('diff', sql.NVarChar, input.diffExplanation)
        .input('summary', sql.NVarChar, input.signalSummary)
        .input('conf', sql.Decimal(3, 2), input.confidence)
        .query(`
            DECLARE @nextVersion INT = (
                SELECT ISNULL(MAX(version_number), 0) + 1
                  FROM SwarmAgentSkillVersions
                 WHERE skill_id = @skillId
            );
            INSERT INTO SwarmAgentSkillVersions
                (skill_id, version_number, prompt_snippet, additional_tool_ids,
                 status, source, source_swarm_id,
                 diff_explanation, signal_summary, confidence)
            OUTPUT INSERTED.*
            VALUES (@skillId, @nextVersion, @snippet, @tools,
                    'proposed', @source, @swarmId,
                    @diff, @summary, @conf);
        `);
    return mapSkillVersion(r.recordset[0]);
}

/**
 * Transactionally promote a `proposed` version to `active`:
 *  - target row → status='active', approved_by/approved_at set
 *  - currently active row (if any) → status='archived'
 *  - parent skill → active_version_id pointer + total_versions counter
 *  - parent skill → last_learned_at = now
 * Either all writes succeed or none. Optionally overwrites the proposal
 * `prompt_snippet` with a user-edited snippet (Edit-and-Accept flow).
 *
 * Returns the new active SkillVersion, or null when the id is unknown
 * or already in a non-`proposed` state.
 */
export async function acceptSkillVersion(
    id: string,
    userId: string,
    editedSnippet?: string,
): Promise<SkillVersion | null> {
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        // 1. Lock the target row + verify it is still in `proposed` status.
        //    The UPDLOCK + HOLDLOCK hint prevents two concurrent accepts
        //    from racing past this guard.
        const target = await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .query(`
                SELECT skill_id, status, prompt_snippet
                  FROM SwarmAgentSkillVersions WITH (UPDLOCK, HOLDLOCK)
                 WHERE id = @id
            `);
        if (target.recordset.length === 0 || target.recordset[0].status !== 'proposed') {
            await tx.rollback();
            return null;
        }
        const skillId = target.recordset[0].skill_id;

        // 2. Optionally overwrite the snippet with an edited version
        //    BEFORE flipping status to `active`.
        if (typeof editedSnippet === 'string' && editedSnippet.length > 0) {
            await new sql.Request(tx)
                .input('id', sql.UniqueIdentifier, id)
                .input('snippet', sql.NVarChar, editedSnippet)
                .query(`
                    UPDATE SwarmAgentSkillVersions
                       SET prompt_snippet = @snippet
                     WHERE id = @id
                `);
        }

        // 3. Archive the currently active version (if any).
        await new sql.Request(tx)
            .input('skillId', sql.UniqueIdentifier, skillId)
            .query(`
                UPDATE v
                   SET v.status = 'archived'
                  FROM SwarmAgentSkillVersions v
                  JOIN SwarmAgentSkills s ON s.id = v.skill_id
                 WHERE v.skill_id = @skillId
                   AND v.id = s.active_version_id
                   AND v.status = 'active'
            `);

        // 4. Promote the proposal to active.
        await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .input('uid', sql.NVarChar, userId)
            .query(`
                UPDATE SwarmAgentSkillVersions
                   SET status = 'active',
                       approved_by = @uid,
                       approved_at = GETUTCDATE()
                 WHERE id = @id
            `);

        // 5. Update the parent skill pointer + counters.
        await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .input('skillId', sql.UniqueIdentifier, skillId)
            .query(`
                UPDATE SwarmAgentSkills
                   SET active_version_id = @id,
                       total_versions = (
                           SELECT COUNT(*) FROM SwarmAgentSkillVersions
                            WHERE skill_id = @skillId AND status <> 'rejected'
                       ),
                       last_learned_at = GETUTCDATE(),
                       updated_at      = GETUTCDATE()
                 WHERE id = @skillId
            `);

        // 6. Read back the now-active version (joined for the response).
        const out = await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .query(`
                SELECT v.id, v.skill_id, v.version_number, v.prompt_snippet,
                       v.additional_tool_ids, v.status, v.source,
                       v.source_swarm_id, v.diff_explanation, v.signal_summary,
                       v.confidence, v.approved_by, v.approved_at, v.created_at,
                       s.name AS skill_name
                  FROM SwarmAgentSkillVersions v
                  JOIN SwarmAgentSkills s ON s.id = v.skill_id
                 WHERE v.id = @id
            `);
        await tx.commit();
        return out.recordset.length === 0 ? null : mapSkillVersion(out.recordset[0]);
    } catch (err) {
        try { await tx.rollback(); } catch { /* ignore */ }
        throw err;
    }
}

export interface SkillSignals {
    /** Reviewer-Notes: messages from reviewer-role agents with severity warn|err. */
    reviewerNotes: string[];
    /** Worker-Outputs: SwarmAgents.last_output of agents that had this skill_id assigned. */
    workerOutputs: string[];
    /** User-Corrections: ALL operator-messages of the swarm. The Foundry-Call decides relevance. */
    userCorrections: string[];
    /** Run-Summary: workspace.result_summary. */
    runSummary: string;
}

/**
 * Collect signals for a single skill from a finished swarm run. The
 * heuristic is intentionally permissive: we hand the raw operator
 * messages (regardless of skill mention) to the Foundry-Call and let it
 * pick what's relevant. Skill-name-keyword matching turned out too
 * brittle with German chats and free-form skill names.
 */
export async function getSkillSignals(
    swarmId: string,
    skillId: string,
): Promise<SkillSignals> {
    const pool = await getPool();

    // 1. Reviewer-notes — messages from agents whose role.name matches "reviewer*"
    //    with severity warn|err. The role.name match is case-insensitive and
    //    covers built-in `reviewer` plus user-defined "Code Reviewer" etc.
    const reviewerRes = await pool.request()
        .input('sid', sql.UniqueIdentifier, swarmId)
        .query(`
            SELECT m.content
              FROM SwarmMessages m
              JOIN SwarmAgents a       ON a.id = m.from_agent_id
              JOIN SwarmAgentRoles r   ON r.id = a.role_id
             WHERE m.swarm_id = @sid
               AND m.severity IN ('warn', 'err')
               AND LOWER(r.name) LIKE '%reviewer%'
             ORDER BY m.created_at ASC
        `);
    const reviewerNotes = reviewerRes.recordset.map((r: any) => String(r.content ?? ''));

    // 2. Worker-outputs — SwarmAgents.last_output of agents that had skillId
    //    in their skill_ids JSON array. Filter in JS to avoid SQL JSON-search
    //    portability issues.
    const agentsRes = await pool.request()
        .input('sid', sql.UniqueIdentifier, swarmId)
        .query(`
            SELECT skill_ids, last_output
              FROM SwarmAgents
             WHERE swarm_id = @sid
               AND last_output IS NOT NULL
        `);
    const lcSkillId = skillId.toLowerCase();
    const workerOutputs: string[] = [];
    for (const row of agentsRes.recordset) {
        const ids = parseJson<string[]>(row.skill_ids, []);
        if (ids.some(id => String(id).toLowerCase() === lcSkillId)) {
            const out = String(row.last_output ?? '').trim();
            if (out.length > 0) workerOutputs.push(out);
        }
    }

    // 3. User-corrections — ALL operator-messages (from_user_id IS NOT NULL),
    //    no skill-name filter. Foundry-Call decides relevance.
    const userRes = await pool.request()
        .input('sid', sql.UniqueIdentifier, swarmId)
        .query(`
            SELECT content
              FROM SwarmMessages
             WHERE swarm_id = @sid
               AND from_user_id IS NOT NULL
             ORDER BY created_at ASC
        `);
    const userCorrections = userRes.recordset.map((r: any) => String(r.content ?? ''));

    // 4. Run-summary — workspace.result_summary
    const wsRes = await pool.request()
        .input('sid', sql.UniqueIdentifier, swarmId)
        .query(`
            SELECT result_summary
              FROM SwarmWorkspaces
             WHERE id = @sid
        `);
    const runSummary = String(wsRes.recordset[0]?.result_summary ?? '');

    return { reviewerNotes, workerOutputs, userCorrections, runSummary };
}

/**
 * Transactionally reject a `proposed` version. Sets status='rejected',
 * approved_by/approved_at — `approved_at` doubles as the cool-off anchor
 * (no new proposals for COOLDOWN_DAYS). The `active_version_id` pointer
 * stays unchanged. Returns the updated row, or null when the id is
 * unknown or already in a non-`proposed` state.
 */
export async function rejectSkillVersion(
    id: string,
    userId: string,
): Promise<SkillVersion | null> {
    const pool = await getPool();
    const tx = new sql.Transaction(pool);
    await tx.begin();
    try {
        const target = await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .query(`
                SELECT status
                  FROM SwarmAgentSkillVersions WITH (UPDLOCK, HOLDLOCK)
                 WHERE id = @id
            `);
        if (target.recordset.length === 0 || target.recordset[0].status !== 'proposed') {
            await tx.rollback();
            return null;
        }

        await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .input('uid', sql.NVarChar, userId)
            .query(`
                UPDATE SwarmAgentSkillVersions
                   SET status = 'rejected',
                       approved_by = @uid,
                       approved_at = GETUTCDATE()
                 WHERE id = @id
            `);

        const out = await new sql.Request(tx)
            .input('id', sql.UniqueIdentifier, id)
            .query(`
                SELECT v.id, v.skill_id, v.version_number, v.prompt_snippet,
                       v.additional_tool_ids, v.status, v.source,
                       v.source_swarm_id, v.diff_explanation, v.signal_summary,
                       v.confidence, v.approved_by, v.approved_at, v.created_at,
                       s.name AS skill_name
                  FROM SwarmAgentSkillVersions v
                  JOIN SwarmAgentSkills s ON s.id = v.skill_id
                 WHERE v.id = @id
            `);
        await tx.commit();
        return out.recordset.length === 0 ? null : mapSkillVersion(out.recordset[0]);
    } catch (err) {
        try { await tx.rollback(); } catch { /* ignore */ }
        throw err;
    }
}
