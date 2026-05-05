import sql from 'mssql';
import { getPool } from './sql-client';
import type {
    AgentRole,
    AgentSkill,
    FlowTemplate,
    FlowGraph,
    FlowState,
    FlowTemplateSettings,
    CommChannel,
    CodeExecution,
    SwarmWorkspaceV2,
    SwarmAgentV2,
    SwarmMessageV2,
    SwarmTaskV2,
    SwarmFullStateV2,
    SwarmMessageSeverity,
    SwarmMessageType,
    EffortLevel,
    ExecutionConfig,
    RolePermissions,
    Attachment,
    InputSchema,
    InputValues,
} from '@/features/swarm/lib/types-v2';
import type { SwarmSchedule } from '@/features/swarm/lib/types-v3';

// =============================================
// HELPERS
// =============================================

function parseJson<T>(val: unknown, fallback: T): T {
    if (!val) return fallback;
    if (typeof val === 'string') {
        try { return JSON.parse(val); } catch { return fallback; }
    }
    return val as T;
}

// =============================================
// MAPPERS
// =============================================

function mapRole(row: any): AgentRole {
    return {
        id: row.id,
        user_id: row.user_id,
        name: row.name,
        description: row.description,
        system_prompt: row.system_prompt ?? '',
        tool_ids: parseJson<string[]>(row.tool_ids, []),
        // V3 (M3b-2): SwarmAgentRoles.mcp_connection_ids holds a JSON array.
        mcp_connection_ids: parseJson<string[]>(row.mcp_connection_ids, []),
        icon_url: row.icon_url ?? null,
        icon_emoji: row.icon_emoji ?? null,
        color: row.color ?? '#6366F1',
        gradient: row.gradient ?? '',
        permissions: parseJson<RolePermissions>(row.permissions, {
            can_spawn_agents: false,
            can_adjust_effort: false,
            can_create_channels: false,
            can_reset_context: false,
        }),
        is_system: !!row.is_system,
        is_published: !!row.is_published,
        created_by: row.created_by ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

function mapSkill(row: any): AgentSkill {
    return {
        id: row.id,
        user_id: row.user_id,
        name: row.name,
        description: row.description ?? null,
        category: row.category ?? null,
        prompt_snippet: row.prompt_snippet ?? '',
        additional_tool_ids: parseJson<string[]>(row.additional_tool_ids, []),
        // V3 (M3b-2): SwarmAgentSkills.additional_mcp_ids holds a JSON array.
        additional_mcp_ids: parseJson<string[]>(row.additional_mcp_ids, []),
        default_attachments: parseJson<Attachment[]>(row.default_attachments, []),
        compatible_role_ids: parseJson<string[] | null>(row.compatible_role_ids, null),
        is_published: !!row.is_published,
        created_by: row.created_by ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

function mapFlowTemplate(row: any): FlowTemplate {
    return {
        id: row.id,
        user_id: row.user_id,
        name: row.name,
        description: row.description ?? null,
        flow_graph: parseJson<FlowGraph>(row.flow_graph, { nodes: [], edges: [] }),
        default_settings: parseJson<FlowTemplateSettings>(row.default_settings, {
            effort_level: 'standard',
            max_spawnable_agents: 10,
            max_iterations: 5,
        }),
        is_published: !!row.is_published,
        icon_emoji: row.icon_emoji ?? null,
        category: row.category ?? null,
        template_version: row.template_version ?? 1,
        parent_template_id: row.parent_template_id ?? null,
        mcp_connection_ids: parseJson<string[]>(row.mcp_connection_ids, []),
        // M2b-1: parse input_schema JSON so the form-renderer gets typed data.
        input_schema: parseJson<InputSchema | null>(row.input_schema, null),
        created_by: row.created_by ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

function mapWorkspaceV2(row: any): SwarmWorkspaceV2 {
    return {
        id: row.id,
        user_id: row.user_id,
        name: row.name,
        mission: row.mission,
        status: row.status,
        team_config: parseJson<Record<string, number> | undefined>(row.team_config, undefined),
        settings: parseJson<Record<string, unknown> | undefined>(row.settings, undefined),
        flow_graph: parseJson<FlowGraph | null>(row.flow_graph, null),
        flow_state: parseJson<FlowState | null>(row.flow_state, null),
        flow_template_id: row.template_id ?? row.flow_template_id ?? null,
        // M2b-1: round-trip the input_values payload from the drawer.
        input_values: parseJson<Record<string, unknown> | null>(row.input_values, null),
        effort_level: row.effort_level ?? 'standard',
        max_spawnable_agents: row.max_spawnable_agents ?? 10,
        max_iterations: row.max_iterations ?? 5,
        current_iteration: row.current_iteration ?? 0,
        git_repo_path: row.git_repo_path ?? null,
        git_branch: row.git_branch ?? null,
        execution_config: parseJson<ExecutionConfig | null>(row.execution_config, null),
        total_execution_cost_eur: parseFloat(row.total_execution_cost_eur) || 0,
        total_llm_cost_eur: parseFloat(row.total_llm_cost_eur) || 0,
        result_summary: row.result_summary ?? null,
        started_at: row.started_at ?? null,
        finished_at: row.finished_at ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

function mapAgentV2(row: any): SwarmAgentV2 {
    return {
        id: row.id,
        swarm_id: row.swarm_id,
        role: row.role ?? undefined,
        role_id: row.role_id,
        agent_name: row.agent_name,
        agent_index: row.agent_index ?? 0,
        status: row.status ?? 'idle',
        current_task: row.current_task ?? null,
        assigned_files: parseJson<string[]>(row.assigned_files, []),
        skill_ids: parseJson<string[]>(row.skill_ids, []),
        spawned_by_agent_id: row.spawned_by_agent_id ?? null,
        is_dynamic: !!row.is_dynamic,
        context_summary: row.context_summary ?? null,
        effort_level: row.effort_level ?? 'standard',
        flow_node_id: row.flow_node_id ?? null,
        message_count: row.message_count ?? 0,
        runtime_seconds: row.runtime_seconds ?? 0,
        last_output: row.last_output ?? null,
        last_activity: row.last_activity ?? null,
        created_at: row.created_at,
        // Joined fields
        role_name: row.role_name ?? undefined,
        role_color: row.role_color ?? undefined,
        role_gradient: row.role_gradient ?? undefined,
        role_icon_emoji: row.role_icon_emoji ?? undefined,
        role_icon_url: row.role_icon_url ?? undefined,
    };
}

function mapMessageV2(row: any): SwarmMessageV2 {
    return {
        id: row.id,
        swarm_id: row.swarm_id,
        from_agent_id: row.from_agent_id ?? null,
        to_agent_id: row.to_agent_id ?? null,
        channel_id: row.channel_id ?? null,
        message_type: row.message_type ?? 'broadcast',
        severity: row.severity ?? 'info',
        content: row.content,
        attachments: parseJson<Attachment[] | null>(row.attachments, null),
        created_at: row.created_at,
        // Joined fields
        from_agent_name: row.from_agent_name ?? undefined,
        from_agent_role_name: row.from_agent_role_name ?? undefined,
        from_agent_role_color: row.from_agent_role_color ?? undefined,
        to_agent_name: row.to_agent_name ?? undefined,
        channel_name: row.channel_name ?? undefined,
    };
}

function mapTaskV2(row: any): SwarmTaskV2 {
    return {
        id: row.id,
        swarm_id: row.swarm_id,
        agent_id: row.agent_id ?? null,
        title: row.title,
        description: row.description ?? null,
        status: row.status ?? 'todo',
        file_ownership: parseJson<string[]>(row.file_ownership, []),
        dependencies: parseJson<string[]>(row.dependencies, []),
        knowledge: row.knowledge ?? null,
        result: row.result ?? null,
        iteration: row.iteration ?? 1,
        git_commit_sha: row.git_commit_sha ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at,
    };
}

function mapCodeExecution(row: any): CodeExecution {
    return {
        id: row.id,
        swarm_id: row.swarm_id,
        agent_id: row.agent_id,
        task_id: row.task_id ?? null,
        language: row.language,
        source_code: row.source_code ?? '',
        input_files: parseJson<{ name: string; content: string }[] | null>(row.input_files, null),
        stdout: row.stdout ?? null,
        stderr: row.stderr ?? null,
        exit_code: row.exit_code ?? null,
        output_files: parseJson<{ name: string; content_url: string }[] | null>(row.output_files, null),
        runtime_ms: row.runtime_ms ?? null,
        resource_config: parseJson<{ vcpu: number; memory_gb: number } | null>(row.resource_config, null),
        estimated_cost_eur: row.estimated_cost_eur != null ? parseFloat(row.estimated_cost_eur) : null,
        created_at: row.created_at,
        // Joined field
        agent_name: row.agent_name ?? undefined,
    };
}

// =============================================
// AGENT ROLES
// =============================================

/**
 * Returns system roles + published roles + the given user's own roles.
 */
export async function getAgentRoles(userId?: string): Promise<AgentRole[]> {
    const pool = await getPool();
    const request = pool.request();
    let where = 'is_system = 1 OR is_published = 1';
    if (userId) {
        request.input('userId', sql.NVarChar, userId);
        where += ' OR user_id = @userId';
    }
    const result = await request.query(
        `SELECT * FROM SwarmAgentRoles WHERE ${where} ORDER BY is_system DESC, name ASC`
    );
    return result.recordset.map(mapRole);
}

export async function getAgentRole(id: string): Promise<AgentRole | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('SELECT * FROM SwarmAgentRoles WHERE id = @id');
    return result.recordset[0] ? mapRole(result.recordset[0]) : null;
}

export async function createAgentRole(
    role: Omit<AgentRole, 'id' | 'created_at' | 'updated_at'>
): Promise<AgentRole> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, role.user_id)
        .input('name', sql.NVarChar, role.name)
        .input('description', sql.NVarChar, role.description)
        .input('systemPrompt', sql.NVarChar, role.system_prompt)
        .input('toolIds', sql.NVarChar, JSON.stringify(role.tool_ids))
        .input('mcpConnectionIds', sql.NVarChar, JSON.stringify(role.mcp_connection_ids ?? []))
        .input('iconUrl', sql.NVarChar, role.icon_url)
        .input('iconEmoji', sql.NVarChar, role.icon_emoji)
        .input('color', sql.NVarChar, role.color)
        .input('gradient', sql.NVarChar, role.gradient)
        .input('permissions', sql.NVarChar, JSON.stringify(role.permissions))
        .input('isSystem', sql.Bit, role.is_system ? 1 : 0)
        .input('isPublished', sql.Bit, role.is_published ? 1 : 0)
        .input('createdBy', sql.NVarChar, role.created_by)
        .query(`
            INSERT INTO SwarmAgentRoles
                (user_id, name, description, system_prompt, tool_ids, mcp_connection_ids, icon_url, icon_emoji, color, gradient, permissions, is_system, is_published, created_by)
            OUTPUT INSERTED.*
            VALUES
                (@userId, @name, @description, @systemPrompt, @toolIds, @mcpConnectionIds, @iconUrl, @iconEmoji, @color, @gradient, @permissions, @isSystem, @isPublished, @createdBy)
        `);
    return mapRole(result.recordset[0]);
}

export async function updateAgentRole(
    id: string,
    updates: Partial<AgentRole>
): Promise<void> {
    const pool = await getPool();
    const setClauses: string[] = ['updated_at = GETUTCDATE()'];
    const request = pool.request().input('id', sql.UniqueIdentifier, id);

    if (updates.name !== undefined) {
        request.input('name', sql.NVarChar, updates.name);
        setClauses.push('name = @name');
    }
    if (updates.description !== undefined) {
        request.input('description', sql.NVarChar, updates.description);
        setClauses.push('description = @description');
    }
    if (updates.system_prompt !== undefined) {
        request.input('systemPrompt', sql.NVarChar, updates.system_prompt);
        setClauses.push('system_prompt = @systemPrompt');
    }
    if (updates.tool_ids !== undefined) {
        request.input('toolIds', sql.NVarChar, JSON.stringify(updates.tool_ids));
        setClauses.push('tool_ids = @toolIds');
    }
    if (updates.mcp_connection_ids !== undefined) {
        request.input('mcpConnectionIds', sql.NVarChar, JSON.stringify(updates.mcp_connection_ids));
        setClauses.push('mcp_connection_ids = @mcpConnectionIds');
    }
    if (updates.icon_url !== undefined) {
        request.input('iconUrl', sql.NVarChar, updates.icon_url);
        setClauses.push('icon_url = @iconUrl');
    }
    if (updates.icon_emoji !== undefined) {
        request.input('iconEmoji', sql.NVarChar, updates.icon_emoji);
        setClauses.push('icon_emoji = @iconEmoji');
    }
    if (updates.color !== undefined) {
        request.input('color', sql.NVarChar, updates.color);
        setClauses.push('color = @color');
    }
    if (updates.gradient !== undefined) {
        request.input('gradient', sql.NVarChar, updates.gradient);
        setClauses.push('gradient = @gradient');
    }
    if (updates.permissions !== undefined) {
        request.input('permissions', sql.NVarChar, JSON.stringify(updates.permissions));
        setClauses.push('permissions = @permissions');
    }
    if (updates.is_published !== undefined) {
        request.input('isPublished', sql.Bit, updates.is_published ? 1 : 0);
        setClauses.push('is_published = @isPublished');
    }

    await request.query(
        `UPDATE SwarmAgentRoles SET ${setClauses.join(', ')} WHERE id = @id AND is_system = 0`
    );
}

export async function deleteAgentRole(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('DELETE FROM SwarmAgentRoles WHERE id = @id AND is_system = 0');
}

// =============================================
// AGENT SKILLS
// =============================================

/**
 * Returns published skills + the given user's own skills.
 */
export async function getAgentSkills(userId?: string): Promise<AgentSkill[]> {
    const pool = await getPool();
    const request = pool.request();
    let where = 'is_published = 1';
    if (userId) {
        request.input('userId', sql.NVarChar, userId);
        where += ' OR user_id = @userId';
    }
    const result = await request.query(
        `SELECT * FROM SwarmAgentSkills WHERE ${where} ORDER BY category, name ASC`
    );
    return result.recordset.map(mapSkill);
}

export async function getAgentSkill(id: string): Promise<AgentSkill | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('SELECT * FROM SwarmAgentSkills WHERE id = @id');
    return result.recordset[0] ? mapSkill(result.recordset[0]) : null;
}

export async function createAgentSkill(
    skill: Omit<AgentSkill, 'id' | 'created_at' | 'updated_at'>
): Promise<AgentSkill> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, skill.user_id)
        .input('name', sql.NVarChar, skill.name)
        .input('description', sql.NVarChar, skill.description)
        .input('category', sql.NVarChar, skill.category)
        .input('promptSnippet', sql.NVarChar, skill.prompt_snippet)
        .input('additionalToolIds', sql.NVarChar, JSON.stringify(skill.additional_tool_ids))
        .input('additionalMcpIds', sql.NVarChar, JSON.stringify(skill.additional_mcp_ids ?? []))
        .input('defaultAttachments', sql.NVarChar, JSON.stringify(skill.default_attachments))
        .input('compatibleRoleIds', sql.NVarChar, skill.compatible_role_ids ? JSON.stringify(skill.compatible_role_ids) : null)
        .input('isPublished', sql.Bit, skill.is_published ? 1 : 0)
        .input('createdBy', sql.NVarChar, skill.created_by)
        .query(`
            INSERT INTO SwarmAgentSkills
                (user_id, name, description, category, prompt_snippet, additional_tool_ids, additional_mcp_ids, default_attachments, compatible_role_ids, is_published, created_by)
            OUTPUT INSERTED.*
            VALUES
                (@userId, @name, @description, @category, @promptSnippet, @additionalToolIds, @additionalMcpIds, @defaultAttachments, @compatibleRoleIds, @isPublished, @createdBy)
        `);
    return mapSkill(result.recordset[0]);
}

export async function updateAgentSkill(
    id: string,
    updates: Partial<AgentSkill>
): Promise<void> {
    const pool = await getPool();
    const setClauses: string[] = ['updated_at = GETUTCDATE()'];
    const request = pool.request().input('id', sql.UniqueIdentifier, id);

    if (updates.name !== undefined) {
        request.input('name', sql.NVarChar, updates.name);
        setClauses.push('name = @name');
    }
    if (updates.description !== undefined) {
        request.input('description', sql.NVarChar, updates.description);
        setClauses.push('description = @description');
    }
    if (updates.category !== undefined) {
        request.input('category', sql.NVarChar, updates.category);
        setClauses.push('category = @category');
    }
    if (updates.prompt_snippet !== undefined) {
        request.input('promptSnippet', sql.NVarChar, updates.prompt_snippet);
        setClauses.push('prompt_snippet = @promptSnippet');
    }
    if (updates.additional_tool_ids !== undefined) {
        request.input('additionalToolIds', sql.NVarChar, JSON.stringify(updates.additional_tool_ids));
        setClauses.push('additional_tool_ids = @additionalToolIds');
    }
    if (updates.additional_mcp_ids !== undefined) {
        request.input('additionalMcpIds', sql.NVarChar, JSON.stringify(updates.additional_mcp_ids));
        setClauses.push('additional_mcp_ids = @additionalMcpIds');
    }
    if (updates.default_attachments !== undefined) {
        request.input('defaultAttachments', sql.NVarChar, JSON.stringify(updates.default_attachments));
        setClauses.push('default_attachments = @defaultAttachments');
    }
    if (updates.compatible_role_ids !== undefined) {
        request.input('compatibleRoleIds', sql.NVarChar, updates.compatible_role_ids ? JSON.stringify(updates.compatible_role_ids) : null);
        setClauses.push('compatible_role_ids = @compatibleRoleIds');
    }
    if (updates.is_published !== undefined) {
        request.input('isPublished', sql.Bit, updates.is_published ? 1 : 0);
        setClauses.push('is_published = @isPublished');
    }

    await request.query(
        `UPDATE SwarmAgentSkills SET ${setClauses.join(', ')} WHERE id = @id`
    );
}

export async function deleteAgentSkill(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('DELETE FROM SwarmAgentSkills WHERE id = @id');
}

// =============================================
// FLOW TEMPLATES
// =============================================

export async function getFlowTemplates(userId?: string): Promise<FlowTemplate[]> {
    const pool = await getPool();
    const request = pool.request();
    let where = 'is_published = 1';
    if (userId) {
        request.input('userId', sql.NVarChar, userId);
        where += ' OR user_id = @userId';
    }
    const result = await request.query(
        `SELECT * FROM SwarmTeamTemplates WHERE ${where} ORDER BY name ASC`
    );
    return result.recordset.map(mapFlowTemplate);
}

/**
 * V3-aware fetch.
 * - scope='system' → user_id IN ('system', NULL) (system seeds — Migration 032
 *   uses literal 'system'; future seeds may use NULL — both signal "system-owned")
 * - scope='user'   → user_id = @userId (caller's own custom templates)
 * - scope='all'    → both, system first
 */
export async function getTeamTemplates(opts: {
    scope: 'system' | 'user' | 'all';
    userId?: string;
}): Promise<FlowTemplate[]> {
    const pool = await getPool();
    const req = pool.request();
    const SYSTEM_FILTER = "(user_id IS NULL OR user_id = 'system')";
    let where: string;
    if (opts.scope === 'system') {
        where = SYSTEM_FILTER;
    } else if (opts.scope === 'user') {
        if (!opts.userId) return [];
        req.input('userId', sql.NVarChar, opts.userId);
        where = 'user_id = @userId';
    } else {
        if (!opts.userId) {
            where = SYSTEM_FILTER;
        } else {
            req.input('userId', sql.NVarChar, opts.userId);
            where = `(${SYSTEM_FILTER} OR user_id = @userId)`;
        }
    }
    const result = await req.query(
        `SELECT * FROM SwarmTeamTemplates WHERE ${where}
         ORDER BY CASE WHEN user_id IS NULL OR user_id = 'system' THEN 0 ELSE 1 END, name ASC`
    );
    return result.recordset.map(mapFlowTemplate);
}

export async function createFlowTemplate(
    tpl: Omit<FlowTemplate, 'id' | 'created_at' | 'updated_at'>
): Promise<FlowTemplate> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, tpl.user_id)
        .input('name', sql.NVarChar, tpl.name)
        .input('description', sql.NVarChar, tpl.description)
        .input('flowGraph', sql.NVarChar, JSON.stringify(tpl.flow_graph))
        .input('defaultSettings', sql.NVarChar, JSON.stringify(tpl.default_settings))
        .input('isPublished', sql.Bit, tpl.is_published ? 1 : 0)
        .input('createdBy', sql.NVarChar, tpl.created_by)
        .query(`
            INSERT INTO SwarmTeamTemplates
                (user_id, name, description, flow_graph, default_settings, is_published, created_by)
            OUTPUT INSERTED.*
            VALUES
                (@userId, @name, @description, @flowGraph, @defaultSettings, @isPublished, @createdBy)
        `);
    return mapFlowTemplate(result.recordset[0]);
}

export async function getFlowTemplate(id: string): Promise<FlowTemplate | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('SELECT * FROM SwarmTeamTemplates WHERE id = @id');
    return result.recordset[0] ? mapFlowTemplate(result.recordset[0]) : null;
}

export async function updateFlowTemplate(
    id: string,
    updates: Partial<FlowTemplate>,
): Promise<void> {
    const pool = await getPool();
    const setClauses: string[] = ['updated_at = GETUTCDATE()'];
    const request = pool.request().input('id', sql.UniqueIdentifier, id);

    if (updates.name !== undefined) {
        request.input('name', sql.NVarChar, updates.name);
        setClauses.push('name = @name');
    }
    if (updates.description !== undefined) {
        request.input('description', sql.NVarChar, updates.description);
        setClauses.push('description = @description');
    }
    if (updates.flow_graph !== undefined) {
        request.input('flowGraph', sql.NVarChar, JSON.stringify(updates.flow_graph));
        setClauses.push('flow_graph = @flowGraph');
    }
    if (updates.default_settings !== undefined) {
        request.input('defaultSettings', sql.NVarChar, JSON.stringify(updates.default_settings));
        setClauses.push('default_settings = @defaultSettings');
    }
    if (updates.is_published !== undefined) {
        request.input('isPublished', sql.Bit, updates.is_published ? 1 : 0);
        setClauses.push('is_published = @isPublished');
    }

    await request.query(
        `UPDATE SwarmTeamTemplates SET ${setClauses.join(', ')} WHERE id = @id`,
    );
}

export async function deleteFlowTemplate(id: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('DELETE FROM SwarmTeamTemplates WHERE id = @id');
}

// =============================================
// CHANNELS
// =============================================

/**
 * Returns all channels for a swarm, including a subscriber_count subquery.
 */
export async function getChannels(swarmId: string): Promise<CommChannel[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .query(`
            SELECT c.*,
                (SELECT COUNT(*) FROM SwarmChannelSubscriptions WHERE channel_id = c.id) AS subscriber_count
            FROM SwarmCommChannels c
            WHERE c.swarm_id = @swarmId
            ORDER BY c.created_at ASC
        `);
    return result.recordset.map((row: any) => ({
        id: row.id,
        swarm_id: row.swarm_id,
        name: row.name,
        description: row.description ?? null,
        created_by_agent_id: row.created_by_agent_id ?? null,
        created_at: row.created_at,
        subscriber_count: row.subscriber_count ?? 0,
    }));
}

export async function createChannel(
    swarmId: string,
    name: string,
    description: string | null,
    agentId: string | null
): Promise<CommChannel> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .input('name', sql.NVarChar, name)
        .input('description', sql.NVarChar, description)
        .input('agentId', sql.UniqueIdentifier, agentId)
        .query(`
            INSERT INTO SwarmCommChannels (swarm_id, name, description, created_by_agent_id)
            OUTPUT INSERTED.*
            VALUES (@swarmId, @name, @description, @agentId)
        `);
    const row = result.recordset[0];
    return {
        id: row.id,
        swarm_id: row.swarm_id,
        name: row.name,
        description: row.description ?? null,
        created_by_agent_id: row.created_by_agent_id ?? null,
        created_at: row.created_at,
        subscriber_count: 0,
    };
}

/**
 * Subscribe an agent to a channel. Idempotent — does nothing if already subscribed.
 */
export async function subscribeChannel(
    channelId: string,
    agentId: string
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('channelId', sql.UniqueIdentifier, channelId)
        .input('agentId', sql.UniqueIdentifier, agentId)
        .query(`
            IF NOT EXISTS (
                SELECT 1 FROM SwarmChannelSubscriptions
                WHERE channel_id = @channelId AND agent_id = @agentId
            )
            INSERT INTO SwarmChannelSubscriptions (channel_id, agent_id)
            VALUES (@channelId, @agentId)
        `);
}

/**
 * Returns the most recent messages from all channels an agent is subscribed to,
 * newest first (caller can reverse for chronological).
 * Used by the agent executor to inject channel context before each LLM call.
 */
export async function getSubscribedChannelMessages(
    agentId: string,
    limit: number = 30,
): Promise<SwarmMessageV2[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('agentId', sql.UniqueIdentifier, agentId)
        .input('limit', sql.Int, limit)
        .query(`
            SELECT TOP (@limit)
                m.*,
                fa.agent_name AS from_agent_name,
                fr.name AS from_agent_role_name,
                fr.color AS from_agent_role_color,
                ta.agent_name AS to_agent_name,
                ch.name AS channel_name
            FROM SwarmMessages m
            INNER JOIN SwarmChannelSubscriptions s ON m.channel_id = s.channel_id
            LEFT JOIN SwarmAgents fa ON m.from_agent_id = fa.id
            LEFT JOIN SwarmAgentRoles fr ON fa.role_id = fr.id
            LEFT JOIN SwarmAgents ta ON m.to_agent_id = ta.id
            LEFT JOIN SwarmCommChannels ch ON m.channel_id = ch.id
            WHERE s.agent_id = @agentId
              AND m.from_agent_id != @agentId   -- exclude own messages
            ORDER BY m.created_at DESC
        `);
    return result.recordset.map(mapMessageV2);
}

/**
 * Returns messages for a channel, joined with agent and role info for display.
 */
export async function getChannelMessages(channelId: string): Promise<SwarmMessageV2[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('channelId', sql.UniqueIdentifier, channelId)
        .query(`
            SELECT
                m.*,
                fa.agent_name AS from_agent_name,
                fr.name AS from_agent_role_name,
                fr.color AS from_agent_role_color,
                ta.agent_name AS to_agent_name,
                ch.name AS channel_name
            FROM SwarmMessages m
            LEFT JOIN SwarmAgents fa ON m.from_agent_id = fa.id
            LEFT JOIN SwarmAgentRoles fr ON fa.role_id = fr.id
            LEFT JOIN SwarmAgents ta ON m.to_agent_id = ta.id
            LEFT JOIN SwarmCommChannels ch ON m.channel_id = ch.id
            WHERE m.channel_id = @channelId
            ORDER BY m.created_at ASC
        `);
    return result.recordset.map(mapMessageV2);
}

// =============================================
// CODE EXECUTIONS
// =============================================

export async function createCodeExecution(
    exec: Omit<CodeExecution, 'id' | 'created_at'>
): Promise<CodeExecution> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, exec.swarm_id)
        .input('agentId', sql.UniqueIdentifier, exec.agent_id)
        .input('taskId', sql.UniqueIdentifier, exec.task_id)
        .input('language', sql.NVarChar, exec.language)
        .input('sourceCode', sql.NVarChar, exec.source_code)
        .input('inputFiles', sql.NVarChar, exec.input_files ? JSON.stringify(exec.input_files) : null)
        .input('stdout', sql.NVarChar, exec.stdout)
        .input('stderr', sql.NVarChar, exec.stderr)
        .input('exitCode', sql.Int, exec.exit_code)
        .input('outputFiles', sql.NVarChar, exec.output_files ? JSON.stringify(exec.output_files) : null)
        .input('runtimeMs', sql.Int, exec.runtime_ms)
        .input('resourceConfig', sql.NVarChar, exec.resource_config ? JSON.stringify(exec.resource_config) : null)
        .input('estimatedCostEur', sql.Decimal(10, 6), exec.estimated_cost_eur)
        .query(`
            INSERT INTO SwarmCodeExecutions
                (swarm_id, agent_id, task_id, language, source_code, input_files, stdout, stderr, exit_code, output_files, runtime_ms, resource_config, estimated_cost_eur)
            OUTPUT INSERTED.*
            VALUES
                (@swarmId, @agentId, @taskId, @language, @sourceCode, @inputFiles, @stdout, @stderr, @exitCode, @outputFiles, @runtimeMs, @resourceConfig, @estimatedCostEur)
        `);
    return mapCodeExecution(result.recordset[0]);
}

export async function getCodeExecution(id: string): Promise<CodeExecution | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query(`
            SELECT ce.*, a.agent_name
            FROM SwarmCodeExecutions ce
            LEFT JOIN SwarmAgents a ON ce.agent_id = a.id
            WHERE ce.id = @id
        `);
    return result.recordset[0] ? mapCodeExecution(result.recordset[0]) : null;
}

export async function getCodeExecutions(
    swarmId: string,
    filters?: { agent_id?: string; task_id?: string; language?: string }
): Promise<CodeExecution[]> {
    const pool = await getPool();
    const conditions = ['ce.swarm_id = @swarmId'];
    const request = pool.request().input('swarmId', sql.UniqueIdentifier, swarmId);

    if (filters?.agent_id) {
        request.input('agentId', sql.UniqueIdentifier, filters.agent_id);
        conditions.push('ce.agent_id = @agentId');
    }
    if (filters?.task_id) {
        request.input('taskId', sql.UniqueIdentifier, filters.task_id);
        conditions.push('ce.task_id = @taskId');
    }
    if (filters?.language) {
        request.input('language', sql.NVarChar, filters.language);
        conditions.push('ce.language = @language');
    }

    const result = await request.query(`
        SELECT ce.*, a.agent_name
        FROM SwarmCodeExecutions ce
        LEFT JOIN SwarmAgents a ON ce.agent_id = a.id
        WHERE ${conditions.join(' AND ')}
        ORDER BY ce.created_at DESC
    `);
    return result.recordset.map(mapCodeExecution);
}

// =============================================
// V2 WORKSPACE OPERATIONS
// =============================================

export interface CreateSwarmWorkspaceV2Params {
    userId: string;
    name: string;
    mission: string;
    flowGraph: FlowGraph;
    flowTemplateId?: string;
    effortLevel: EffortLevel;
    maxSpawnableAgents: number;
    maxIterations: number;
    executionConfig?: ExecutionConfig;
    gitRepoPath?: string;
    modelId?: string;
    /** M2b-1: payload from the team-library drawer's <InputForm>. */
    inputValues?: Record<string, unknown>;
    /** M3a: link this run back to its parent schedule (null for one-off runs). */
    scheduleId?: string | null;
}

export async function createSwarmWorkspaceV2(
    params: CreateSwarmWorkspaceV2Params
): Promise<SwarmWorkspaceV2> {
    const pool = await getPool();
    const settings = params.modelId ? JSON.stringify({ model_id: params.modelId }) : null;
    const inputValuesJson =
        params.inputValues && Object.keys(params.inputValues).length > 0
            ? JSON.stringify(params.inputValues)
            : null;
    const result = await pool.request()
        .input('userId', sql.NVarChar, params.userId)
        .input('name', sql.NVarChar, params.name)
        .input('mission', sql.NVarChar, params.mission)
        .input('flowGraph', sql.NVarChar, JSON.stringify(params.flowGraph))
        .input('flowTemplateId', sql.UniqueIdentifier, params.flowTemplateId ?? null)
        .input('effortLevel', sql.NVarChar, params.effortLevel)
        .input('maxSpawnableAgents', sql.Int, params.maxSpawnableAgents)
        .input('maxIterations', sql.Int, params.maxIterations)
        .input('executionConfig', sql.NVarChar, params.executionConfig ? JSON.stringify(params.executionConfig) : null)
        .input('gitRepoPath', sql.NVarChar, params.gitRepoPath ?? null)
        .input('settings', sql.NVarChar, settings)
        .input('engineVersion', sql.NVarChar, 'v3')
        .input('inputValues', sql.NVarChar, inputValuesJson)
        .input('scheduleId', sql.UniqueIdentifier, params.scheduleId ?? null)
        .query(`
            INSERT INTO SwarmWorkspaces
                (user_id, name, mission, flow_graph, template_id, effort_level, max_spawnable_agents, max_iterations, execution_config, git_repo_path, settings, engine_version, input_values, schedule_id)
            OUTPUT INSERTED.*
            VALUES
                (@userId, @name, @mission, @flowGraph, @flowTemplateId, @effortLevel, @maxSpawnableAgents, @maxIterations, @executionConfig, @gitRepoPath, @settings, @engineVersion, @inputValues, @scheduleId)
        `);
    return mapWorkspaceV2(result.recordset[0]);
}

/**
 * Stores the resolved git branch on the workspace so agents can find it.
 * Also persists the (possibly normalized) repo path.
 */
export async function updateSwarmGitInfo(
    swarmId: string,
    gitRepoPath: string,
    gitBranch: string,
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, swarmId)
        .input('repoPath', sql.NVarChar, gitRepoPath)
        .input('branch', sql.NVarChar, gitBranch)
        .query(`
            UPDATE SwarmWorkspaces
            SET git_repo_path = @repoPath,
                git_branch = @branch,
                updated_at = GETUTCDATE()
            WHERE id = @id
        `);
}

/**
 * Updates flow_state and current_iteration on a workspace.
 */
export async function updateFlowState(
    swarmId: string,
    flowState: FlowState
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, swarmId)
        .input('flowState', sql.NVarChar, JSON.stringify(flowState))
        .input('currentIteration', sql.Int, flowState.current_iteration)
        .query(`
            UPDATE SwarmWorkspaces
            SET flow_state = @flowState,
                current_iteration = @currentIteration,
                updated_at = GETUTCDATE()
            WHERE id = @id
        `);
}

/**
 * Increments total_execution_cost_eur by the given amount.
 */
export async function updateSwarmCost(
    swarmId: string,
    additionalCost: number
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, swarmId)
        .input('cost', sql.Decimal(10, 2), additionalCost)
        .query(`
            UPDATE SwarmWorkspaces
            SET total_execution_cost_eur = ISNULL(total_execution_cost_eur, 0) + @cost,
                updated_at = GETUTCDATE()
            WHERE id = @id
        `);
}

/**
 * Returns the full state for a V2 swarm: workspace + agents (joined with roles) +
 * tasks + messages (joined with agents/roles/channels) + channels + executions.
 * Queries run in parallel via Promise.all.
 */
export async function getSwarmFullStateV2(
    swarmId: string
): Promise<SwarmFullStateV2 | null> {
    const pool = await getPool();

    // First fetch workspace to check existence
    const wsResult = await pool.request()
        .input('id', sql.UniqueIdentifier, swarmId)
        .query('SELECT * FROM SwarmWorkspaces WHERE id = @id');
    if (!wsResult.recordset[0]) return null;

    const workspace = mapWorkspaceV2(wsResult.recordset[0]);

    // Parallel fetch of all related entities
    const [agentsResult, tasksResult, messagesResult, channelsResult, execsResult] =
        await Promise.all([
            // Agents joined with roles
            pool.request()
                .input('swarmId', sql.UniqueIdentifier, swarmId)
                .query(`
                    SELECT
                        a.*,
                        r.name AS role_name,
                        r.color AS role_color,
                        r.gradient AS role_gradient,
                        r.icon_emoji AS role_icon_emoji,
                        r.icon_url AS role_icon_url
                    FROM SwarmAgents a
                    LEFT JOIN SwarmAgentRoles r ON a.role_id = r.id
                    WHERE a.swarm_id = @swarmId
                    ORDER BY a.agent_index ASC
                `),
            // Tasks
            pool.request()
                .input('swarmId', sql.UniqueIdentifier, swarmId)
                .query(`
                    SELECT * FROM SwarmTasks
                    WHERE swarm_id = @swarmId
                    ORDER BY created_at ASC
                `),
            // Messages joined with agents, roles, channels
            pool.request()
                .input('swarmId', sql.UniqueIdentifier, swarmId)
                .query(`
                    SELECT TOP(200)
                        m.*,
                        fa.agent_name AS from_agent_name,
                        fr.name AS from_agent_role_name,
                        fr.color AS from_agent_role_color,
                        ta.agent_name AS to_agent_name,
                        ch.name AS channel_name
                    FROM SwarmMessages m
                    LEFT JOIN SwarmAgents fa ON m.from_agent_id = fa.id
                    LEFT JOIN SwarmAgentRoles fr ON fa.role_id = fr.id
                    LEFT JOIN SwarmAgents ta ON m.to_agent_id = ta.id
                    LEFT JOIN SwarmCommChannels ch ON m.channel_id = ch.id
                    WHERE m.swarm_id = @swarmId
                    ORDER BY m.created_at DESC
                `),
            // Channels with subscriber_count
            pool.request()
                .input('swarmId', sql.UniqueIdentifier, swarmId)
                .query(`
                    SELECT c.*,
                        (SELECT COUNT(*) FROM SwarmChannelSubscriptions WHERE channel_id = c.id) AS subscriber_count
                    FROM SwarmCommChannels c
                    WHERE c.swarm_id = @swarmId
                    ORDER BY c.created_at ASC
                `),
            // Code executions
            pool.request()
                .input('swarmId', sql.UniqueIdentifier, swarmId)
                .query(`
                    SELECT ce.*, a.agent_name
                    FROM SwarmCodeExecutions ce
                    LEFT JOIN SwarmAgents a ON ce.agent_id = a.id
                    WHERE ce.swarm_id = @swarmId
                    ORDER BY ce.created_at DESC
                `),
        ]);

    return {
        workspace,
        agents: agentsResult.recordset.map(mapAgentV2),
        tasks: tasksResult.recordset.map(mapTaskV2),
        messages: messagesResult.recordset.reverse().map(mapMessageV2), // reverse to chronological
        channels: channelsResult.recordset.map((row: any) => ({
            id: row.id,
            swarm_id: row.swarm_id,
            name: row.name,
            description: row.description ?? null,
            created_by_agent_id: row.created_by_agent_id ?? null,
            created_at: row.created_at,
            subscriber_count: row.subscriber_count ?? 0,
        })),
        executions: execsResult.recordset.map(mapCodeExecution),
    };
}

// =============================================
// V2 AGENT CREATION
// =============================================

export interface CreateSwarmAgentV2Params {
    swarmId: string;
    roleId: string;
    agentName: string;
    agentIndex: number;
    skillIds?: string[];
    effortLevel?: EffortLevel;
    flowNodeId?: string;
    spawnedByAgentId?: string;
    isDynamic?: boolean;
}

export async function createSwarmAgentV2(
    params: CreateSwarmAgentV2Params
): Promise<SwarmAgentV2> {
    const pool = await getPool();
    const result = await pool.request()
        .input('swarmId', sql.UniqueIdentifier, params.swarmId)
        .input('roleId', sql.UniqueIdentifier, params.roleId)
        .input('agentName', sql.NVarChar, params.agentName)
        .input('agentIndex', sql.Int, params.agentIndex)
        .input('skillIds', sql.NVarChar, JSON.stringify(params.skillIds ?? []))
        .input('effortLevel', sql.NVarChar, params.effortLevel ?? 'standard')
        .input('flowNodeId', sql.NVarChar, params.flowNodeId ?? null)
        .input('spawnedByAgentId', sql.UniqueIdentifier, params.spawnedByAgentId ?? null)
        .input('isDynamic', sql.Bit, params.isDynamic ? 1 : 0)
        .query(`
            INSERT INTO SwarmAgents
                (swarm_id, role, role_id, agent_name, agent_index, skill_ids, effort_level, flow_node_id, spawned_by_agent_id, is_dynamic)
            OUTPUT INSERTED.*
            VALUES
                (@swarmId, 'agent', @roleId, @agentName, @agentIndex, @skillIds, @effortLevel, @flowNodeId, @spawnedByAgentId, @isDynamic)
        `);
    return mapAgentV2(result.recordset[0]);
}

// =============================================
// V2 MESSAGE CREATION
// =============================================

export async function addSwarmMessageV2(
    swarmId: string,
    fromAgentId: string | null,
    toAgentId: string | null,
    severity: SwarmMessageSeverity,
    content: string,
    options?: {
        channelId?: string;
        messageType?: SwarmMessageType;
        attachments?: Attachment[];
    }
): Promise<void> {
    const pool = await getPool();
    const messageType = options?.messageType ?? (options?.channelId ? 'channel' : (toAgentId ? 'direct' : 'broadcast'));

    await pool.request()
        .input('swarmId', sql.UniqueIdentifier, swarmId)
        .input('fromAgentId', sql.UniqueIdentifier, fromAgentId)
        .input('toAgentId', sql.UniqueIdentifier, toAgentId)
        .input('severity', sql.NVarChar, severity)
        .input('content', sql.NVarChar, content)
        .input('channelId', sql.UniqueIdentifier, options?.channelId ?? null)
        .input('messageType', sql.NVarChar, messageType)
        .input('attachments', sql.NVarChar, options?.attachments ? JSON.stringify(options.attachments) : null)
        .query(`
            INSERT INTO SwarmMessages
                (swarm_id, from_agent_id, to_agent_id, severity, content, channel_id, message_type, attachments)
            VALUES
                (@swarmId, @fromAgentId, @toAgentId, @severity, @content, @channelId, @messageType, @attachments)
        `);

    // Increment message count on sender agent
    if (fromAgentId) {
        await pool.request()
            .input('agentId', sql.UniqueIdentifier, fromAgentId)
            .query('UPDATE SwarmAgents SET message_count = message_count + 1 WHERE id = @agentId');
    }
}

// =============================================
// SWARM SCHEDULES (M3a — cron-driven recurring runs)
// =============================================

function mapSchedule(row: any): SwarmSchedule {
    return {
        id: row.id,
        user_id: row.user_id,
        template_id: row.template_id,
        name: row.name,
        cron_expression: row.cron_expression,
        input_values: parseJson<InputValues | null>(row.input_values, null),
        enabled: !!row.enabled,
        last_run_at: row.last_run_at ?? null,
        next_run_at: row.next_run_at ?? null,
        created_at: row.created_at,
    };
}

export async function listSchedules(userId: string): Promise<SwarmSchedule[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('userId', sql.NVarChar, userId)
        .query(`
            SELECT * FROM SwarmSchedules
            WHERE user_id = @userId
            ORDER BY created_at DESC
        `);
    return result.recordset.map(mapSchedule);
}

export async function getSchedule(id: string): Promise<SwarmSchedule | null> {
    const pool = await getPool();
    const result = await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .query('SELECT * FROM SwarmSchedules WHERE id = @id');
    return result.recordset[0] ? mapSchedule(result.recordset[0]) : null;
}

export interface CreateScheduleParams {
    userId: string;
    templateId: string;
    name: string;
    cronExpression: string;
    inputValues: InputValues | null;
    nextRunAt: Date;
    enabled?: boolean;
}

export async function createSchedule(opts: CreateScheduleParams): Promise<SwarmSchedule> {
    const pool = await getPool();
    const inputValuesJson =
        opts.inputValues && Object.keys(opts.inputValues).length > 0
            ? JSON.stringify(opts.inputValues)
            : null;
    const result = await pool.request()
        .input('userId', sql.NVarChar, opts.userId)
        .input('templateId', sql.UniqueIdentifier, opts.templateId)
        .input('name', sql.NVarChar, opts.name)
        .input('cronExpression', sql.NVarChar, opts.cronExpression)
        .input('inputValues', sql.NVarChar, inputValuesJson)
        .input('enabled', sql.Bit, opts.enabled === false ? 0 : 1)
        .input('nextRunAt', sql.DateTime2, opts.nextRunAt)
        .query(`
            INSERT INTO SwarmSchedules
                (user_id, template_id, name, cron_expression, input_values, enabled, next_run_at)
            OUTPUT INSERTED.*
            VALUES
                (@userId, @templateId, @name, @cronExpression, @inputValues, @enabled, @nextRunAt)
        `);
    return mapSchedule(result.recordset[0]);
}

export interface UpdateSchedulePatch {
    enabled?: boolean;
    cronExpression?: string;
    name?: string;
    nextRunAt?: Date;
}

/**
 * Updates a schedule. Caller must restrict by user_id externally; this helper
 * applies a hard `WHERE id = @id AND user_id = @userId` to prevent cross-tenant edits.
 */
export async function updateSchedule(
    id: string,
    userId: string,
    patch: UpdateSchedulePatch,
): Promise<void> {
    const pool = await getPool();
    const setClauses: string[] = [];
    const request = pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .input('userId', sql.NVarChar, userId);

    if (patch.enabled !== undefined) {
        request.input('enabled', sql.Bit, patch.enabled ? 1 : 0);
        setClauses.push('enabled = @enabled');
    }
    if (patch.cronExpression !== undefined) {
        request.input('cronExpression', sql.NVarChar, patch.cronExpression);
        setClauses.push('cron_expression = @cronExpression');
    }
    if (patch.name !== undefined) {
        request.input('name', sql.NVarChar, patch.name);
        setClauses.push('name = @name');
    }
    if (patch.nextRunAt !== undefined) {
        request.input('nextRunAt', sql.DateTime2, patch.nextRunAt);
        setClauses.push('next_run_at = @nextRunAt');
    }

    if (setClauses.length === 0) return;

    await request.query(
        `UPDATE SwarmSchedules SET ${setClauses.join(', ')} WHERE id = @id AND user_id = @userId`
    );
}

export async function deleteSchedule(id: string, userId: string): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .input('userId', sql.NVarChar, userId)
        .query('DELETE FROM SwarmSchedules WHERE id = @id AND user_id = @userId');
}

/**
 * Returns schedules whose `next_run_at` is in the past (or now) and which are
 * enabled. Used by the tick endpoint to find due schedules.
 */
export async function getDueSchedules(now: Date): Promise<SwarmSchedule[]> {
    const pool = await getPool();
    const result = await pool.request()
        .input('now', sql.DateTime2, now)
        .query(`
            SELECT * FROM SwarmSchedules
            WHERE enabled = 1 AND next_run_at IS NOT NULL AND next_run_at <= @now
            ORDER BY next_run_at ASC
        `);
    return result.recordset.map(mapSchedule);
}

/**
 * Atomically updates `last_run_at` + `next_run_at` after a schedule has been
 * processed by the tick endpoint. Updated BEFORE the actual run is fired so a
 * long-running execution does not block subsequent ticks.
 */
export async function markScheduleRun(
    id: string,
    lastRunAt: Date,
    nextRunAt: Date,
): Promise<void> {
    const pool = await getPool();
    await pool.request()
        .input('id', sql.UniqueIdentifier, id)
        .input('lastRunAt', sql.DateTime2, lastRunAt)
        .input('nextRunAt', sql.DateTime2, nextRunAt)
        .query(`
            UPDATE SwarmSchedules
            SET last_run_at = @lastRunAt,
                next_run_at = @nextRunAt
            WHERE id = @id
        `);
}

/**
 * Returns true if the given schedule has a workspace currently in `running`
 * or `paused` state. Used by the tick endpoint to skip overlapping runs.
 */
export async function hasActiveRunForSchedule(scheduleId: string): Promise<boolean> {
    const pool = await getPool();
    const result = await pool.request()
        .input('scheduleId', sql.UniqueIdentifier, scheduleId)
        .query(`
            SELECT TOP 1 status FROM SwarmWorkspaces
            WHERE schedule_id = @scheduleId AND status IN ('running', 'paused')
            ORDER BY created_at DESC
        `);
    return result.recordset.length > 0;
}
